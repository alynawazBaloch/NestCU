const https = require('https');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { emitToUser } = require('./socket.service');

const isInQuietHours = (quietHours) => {
  if (!quietHours || !quietHours.enabled) return false;
  const start = quietHours.start || '22:00';
  const end = quietHours.end || '07:00';
  
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  
  const [startH, startM] = start.split(':').map(Number);
  const startMinutes = (startH || 0) * 60 + (startM || 0);
  
  const [endH, endM] = end.split(':').map(Number);
  const endMinutes = (endH || 0) * 60 + (endM || 0);
  
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  } else {
    // Crosses midnight, e.g. 22:00 to 07:00
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
};

/**
 * Send push notification to one or multiple users via Expo Push API
 * @param {string|Array<string>} userIds - Target user ID or array of user IDs
 * @param {object} message - { title, body, data, sound, priority }
 * @param {string} preferenceKey - Key in notificationSettings (default: 'rideUpdates')
 */
const sendPushNotification = async (userIds, message, preferenceKey = 'rideUpdates') => {
  try {
    const ids = Array.isArray(userIds) ? userIds : [userIds];
    if (ids.length === 0) return;

    // Fetch users with their expo push tokens, notification settings, and privacy settings
    const users = await User.find({
      _id: { $in: ids },
      expoPushToken: { $exists: true, $ne: null }
    }).select('expoPushToken notificationSettings privacySettings');

    const messages = [];

    for (const user of users) {
      // Check notification preferences if specified (safety alerts and account actions pass null)
      if (preferenceKey && user.notificationSettings) {
        if (user.notificationSettings[preferenceKey] === false) {
          continue;
        }
        if ((preferenceKey === 'newMessages' || preferenceKey === 'messages') &&
            (user.notificationSettings.newMessages === false || user.notificationSettings.messages === false)) {
          continue;
        }
      }

      // Check quiet hours: hold back non-emergency pushes
      const isEmergency = !preferenceKey || message?.data?.type === 'safety_emergency' || message?.data?.type === 'user_banned';
      if (!isEmergency && isInQuietHours(user.notificationSettings?.quietHours)) {
        continue;
      }

      const token = user.expoPushToken;
      if (!token || typeof token !== 'string') continue;

      // Validate Expo push token format
      if (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken[')) {
        continue;
      }

      const isMessagePush =
        preferenceKey === 'newMessages' ||
        preferenceKey === 'messages' ||
        message.data?.module === 'messages' ||
        message.data?.type === 'new_message' ||
        message.data?.type === 'chat' ||
        message.data?.type === 'chat_message';

      // Hide message preview if enabled
      let pushBody = message.body;
      if (user.privacySettings?.hideMessagePreviews && isMessagePush) {
        pushBody = 'New message received';
      }

      messages.push({
        to: token,
        sound: message.sound || 'default',
        title: message.title,
        body: pushBody,
        data: message.data || {},
        priority: message.priority || 'high',
        channelId: message.channelId || (isMessagePush ? 'messages' : 'rides-channel'),
        badge: typeof message.badge === 'number' ? message.badge : 1
      });
    }

    if (messages.length === 0) return;

    // Expo Push API allows up to 100 messages per request
    const CHUNK_SIZE = 100;
    for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
      const chunk = messages.slice(i, i + CHUNK_SIZE);
      const dataString = JSON.stringify(chunk);

      const options = {
        hostname: 'exp.host',
        port: 443,
        path: '/--/api/v2/push/send',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(dataString),
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip, deflate'
        }
      };

      await new Promise((resolve) => {
        const req = https.request(options, (res) => {
          let responseBody = '';
          res.on('data', (c) => {
            responseBody += c;
          });
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              try {
                const parsed = JSON.parse(responseBody);
                console.log('[PushService] Expo Push API response:', JSON.stringify(parsed));
                if (parsed && Array.isArray(parsed.data)) {
                  parsed.data.forEach((ticket, idx) => {
                    if (ticket && ticket.status === 'error' && ticket.details && ticket.details.error === 'DeviceNotRegistered') {
                      const badToken = chunk[idx] ? chunk[idx].to : null;
                      if (badToken) {
                        console.log(`DeviceNotRegistered received for token ${badToken.slice(0, 20)}... - clearing user token`);
                        User.updateMany({ expoPushToken: badToken }, { $set: { expoPushToken: null } }).catch(e => {
                          console.error('Error clearing unregistered token:', e.message);
                        });
                      }
                    }
                  });
                }
              } catch (jsonErr) {
                console.log('[PushService] Expo Push raw response:', responseBody);
              }
            } else {
              console.warn(`[PushService] Expo push send warning (status ${res.statusCode}):`, responseBody);
            }
            resolve();
          });
        });

        req.setTimeout(5000, () => {
          console.warn('[PushService] Expo push request timed out');
          req.destroy();
          resolve();
        });

        req.on('error', (e) => {
          console.error('[PushService] Expo push request error:', e.message);
          resolve();
        });

        req.write(dataString);
        req.end();
      });
    }
  } catch (err) {
    console.error('Error in sendPushNotification:', err.message);
  }
};

/**
 * Send emergency alert push notification to all admins
 */
const sendAdminEmergencyPush = async (emergencyData) => {
  try {
    const adminUsers = await User.find({
      role: 'admin',
      expoPushToken: { $exists: true, $ne: null }
    }).select('_id');

    const adminIds = adminUsers.map(a => a._id);
    if (adminIds.length > 0) {
      await sendPushNotification(adminIds, {
        title: '🚨 SAFETY EMERGENCY ALERT',
        body: `Emergency SOS triggered by ${emergencyData.userName || 'a student'} on Ride #${String(emergencyData.rideId).slice(-6)}`,
        data: {
          type: 'safety_emergency',
          rideId: emergencyData.rideId,
          coords: emergencyData.coords
        },
        priority: 'high'
      }, null);
    }
  } catch (err) {
    console.error('Error sending admin emergency push:', err.message);
  }
};

/**
 * Create an in-app notification and optionally trigger push notification.
 * Respects user preferences: if preferenceKey is set and user opted out, suppresses both in-app and push.
 * Collapses duplicate notifications within 15 minutes.
 */
const createAppNotification = async ({
  userId,
  type,
  module = 'general',
  title,
  body,
  refId = null,
  actor = null,
  data = {},
  preferenceKey = null,
  skipPush = false
}) => {
  try {
    const user = await User.findById(userId).select('notificationSettings');
    if (!user) return null;

    // Check preference toggle (e.g. rideUpdates, newMessages, bookInquiries, techInquiries, academicActivity, announcements)
    if (preferenceKey && user.notificationSettings) {
      if (user.notificationSettings[preferenceKey] === false) {
        return null;
      }
      if ((preferenceKey === 'newMessages' || preferenceKey === 'messages') &&
          (user.notificationSettings.newMessages === false || user.notificationSettings.messages === false)) {
        return null;
      }
    }

    // Collapse repeats within 15 minutes
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
    const existingNotif = await Notification.findOne({
      user: userId,
      type,
      module,
      refId: refId || null,
      actor: actor || null,
      isRead: false,
      isDeleted: false,
      updatedAt: { $gte: fifteenMinsAgo }
    });

    let notif;
    if (existingNotif) {
      existingNotif.count = (existingNotif.count || 1) + 1;
      existingNotif.title = title;
      existingNotif.body = body;
      existingNotif.data = { ...(existingNotif.data || {}), ...data };
      existingNotif.updatedAt = new Date();
      await existingNotif.save();
      notif = existingNotif;
    } else {
      notif = new Notification({
        user: userId,
        type,
        module,
        title,
        body,
        refId,
        actor,
        data,
        count: 1
      });
      await notif.save();
    }

    // Populate actor for live socket broadcast
    const populated = await Notification.findById(notif._id).populate('actor', 'name avatarUrl');
    emitToUser(userId, 'notification:new', populated || notif);

    if (!skipPush) {
      await sendPushNotification(userId, {
        title,
        body,
        data: {
          ...data,
          notificationId: notif._id.toString(),
          type,
          module,
          refId: refId ? refId.toString() : null
        }
      }, preferenceKey);
    }

    return notif;
  } catch (err) {
    console.error('Error creating in-app notification:', err.message);
    return null;
  }
};

module.exports = {
  sendPush: sendPushNotification,
  sendPushNotification,
  sendAdminEmergencyPush,
  createAppNotification
};
