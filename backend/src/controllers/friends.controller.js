const mongoose = require('mongoose');
const User = require('../models/User');
const FriendRequest = require('../models/FriendRequest');
const Conversation = require('../models/Conversation');
const { emitToUser } = require('../services/socket.service');
const { sendPush, createAppNotification } = require('../services/push.service');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extractRollNumber = (u) => {
  if (!u) return '';
  if (u.rollNumber) return String(u.rollNumber).toUpperCase();
  if (u.email) return String(u.email).split('@')[0].trim().toUpperCase();
  return '';
};

const formatPeer = (u) => {
  if (!u) return null;
  return {
    _id: u._id,
    name: u.name,
    rollNumber: extractRollNumber(u),
    department: u.department || '',
    yearOfStudy: u.yearOfStudy || '',
    year: u.yearOfStudy || '',
    avatarUrl: u.avatarUrl || '',
    communityRating: u.communityRating || 0,
  };
};

// GET /api/friends/search?q=<query>&page=1&limit=200
exports.searchPeers = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 500);
    const skip = (page - 1) * limit;

    const currentUser = await User.findById(meId).select('friends blockedUsers').lean();
    const myFriendSet = new Set((currentUser?.friends || []).map((id) => id.toString()));
    const blockedByMeIds = (currentUser?.blockedUsers || []).map((id) => id.toString());

    const filter = {
      _id: { $ne: meId, $nin: blockedByMeIds },
      status: 'active',
      role: { $ne: 'system' },
      email: { $not: /(keepalive|regression|playwright|teststudent|johndoe)/i },
      blockedUsers: { $ne: meId },
    };

    if (rawQ) {
      const escaped = escapeRegex(rawQ);
      const rx = new RegExp(escaped, 'i');
      const emailPrefixRx = new RegExp(`^[^@]*${escaped}[^@]*@`, 'i');
      filter.$or = [
        { rollNumber: rx },
        { email: emailPrefixRx },
        { name: rx },
        { department: rx },
      ];
    }

    const [users, total, pendingRequests] = await Promise.all([
      User.find(filter)
        .select('name email rollNumber department yearOfStudy avatarUrl communityRating createdAt')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      FriendRequest.find({
        status: 'pending',
        $or: [{ from: meId }, { to: meId }],
      }).lean(),
    ]);

    const outgoingMap = new Map();
    const incomingMap = new Map();
    for (const r of pendingRequests) {
      const fromStr = r.from.toString();
      const toStr = r.to.toString();
      if (fromStr === meId.toString()) {
        outgoingMap.set(toStr, r._id.toString());
      } else if (toStr === meId.toString()) {
        incomingMap.set(fromStr, r._id.toString());
      }
    }

    const results = users.map((u) => {
      const idStr = u._id.toString();
      let friendshipStatus = 'none';
      let requestId = null;

      if (myFriendSet.has(idStr)) {
        friendshipStatus = 'friends';
      } else if (outgoingMap.has(idStr)) {
        friendshipStatus = 'outgoing_pending';
        requestId = outgoingMap.get(idStr);
      } else if (incomingMap.has(idStr)) {
        friendshipStatus = 'incoming_pending';
        requestId = incomingMap.get(idStr);
      }

      return {
        ...formatPeer(u),
        friendshipStatus,
        requestId,
      };
    });

    res.status(200).json({ users: results, total, page, limit });
  } catch (err) {
    next(err);
  }
};

// GET /api/friends - friends list + incoming + outgoing requests
exports.getFriendsOverview = async (req, res, next) => {
  try {
    const meId = req.user._id;

    const [meDoc, incomingDocs, outgoingDocs] = await Promise.all([
      User.findById(meId)
        .select('friends')
        .populate({
          path: 'friends',
          select: 'name email rollNumber department yearOfStudy avatarUrl communityRating',
        })
        .lean(),
      FriendRequest.find({ to: meId, status: 'pending' })
        .populate('from', 'name email rollNumber department yearOfStudy avatarUrl communityRating')
        .sort({ createdAt: -1 })
        .lean(),
      FriendRequest.find({ from: meId, status: 'pending' })
        .populate('to', 'name email rollNumber department yearOfStudy avatarUrl communityRating')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const friends = (meDoc?.friends || [])
      .filter(Boolean)
      .map((u) => ({ ...formatPeer(u), friendshipStatus: 'friends' }));

    const incomingRequests = incomingDocs
      .filter((r) => r.from)
      .map((r) => ({
        _id: r._id,
        status: r.status,
        createdAt: r.createdAt,
        user: { ...formatPeer(r.from), friendshipStatus: 'incoming_pending', requestId: r._id },
      }));

    const outgoingRequests = outgoingDocs
      .filter((r) => r.to)
      .map((r) => ({
        _id: r._id,
        status: r.status,
        createdAt: r.createdAt,
        user: { ...formatPeer(r.to), friendshipStatus: 'outgoing_pending', requestId: r._id },
      }));

    res.status(200).json({ friends, incomingRequests, outgoingRequests });
  } catch (err) {
    next(err);
  }
};

// POST /api/friends/request/:userId
exports.sendFriendRequest = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const targetId = req.params.userId;

    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (targetId.toString() === meId.toString()) {
      return res.status(400).json({ error: 'You cannot send a friend request to yourself.' });
    }

    const [meUser, targetUser] = await Promise.all([
      User.findById(meId).select('name rollNumber email avatarUrl department yearOfStudy friends blockedUsers'),
      User.findById(targetId).select('name rollNumber email avatarUrl department yearOfStudy status blockedUsers'),
    ]);

    if (!targetUser || targetUser.status !== 'active') {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const isBlocked =
      meUser?.blockedUsers?.some((b) => b.toString() === targetId.toString()) ||
      targetUser?.blockedUsers?.some((b) => b.toString() === meId.toString());
    if (isBlocked) {
      return res.status(403).json({ error: 'Cannot send a friend request to this user.' });
    }

    if (meUser?.friends?.some((f) => f.toString() === targetId.toString())) {
      return res.status(200).json({
        status: 'friends',
        message: 'You are already friends.',
      });
    }

    // If reverse pending request exists from target -> me, auto-accept both into friends
    const reverseRequest = await FriendRequest.findOne({
      from: targetId,
      to: meId,
      status: 'pending',
    });

    if (reverseRequest) {
      reverseRequest.status = 'accepted';
      await reverseRequest.save();

      await Promise.all([
        User.updateOne({ _id: meId }, { $addToSet: { friends: targetId } }),
        User.updateOne({ _id: targetId }, { $addToSet: { friends: meId } }),
        Conversation.updateMany(
          {
            isGroup: { $ne: true },
            participants: { $all: [meId, targetId], $size: 2 },
            requestStatus: 'pending',
          },
          { $set: { requestStatus: 'active', requestedBy: null } }
        ),
      ]);

      emitToUser(targetId, 'conversation:request_accepted', { participants: [meId.toString(), targetId.toString()] });
      emitToUser(meId, 'conversation:request_accepted', { participants: [meId.toString(), targetId.toString()] });

      emitToUser(targetId, 'friend:accepted', {
        requestId: reverseRequest._id.toString(),
        user: formatPeer(meUser),
      });
      emitToUser(meId, 'friend:accepted', {
        requestId: reverseRequest._id.toString(),
        user: formatPeer(targetUser),
      });

      const title = 'Friend Request Accepted';
      const body = `${req.user.name || 'A student'} accepted your friend request!`;
      await createAppNotification({
        userId: targetId,
        type: 'friend_accepted',
        module: 'friends',
        title,
        body,
        refId: reverseRequest._id,
        actor: meId,
        data: { type: 'friend_accepted', module: 'friends', userId: meId.toString() },
        skipPush: true,
      });
      await sendPush([targetId], {
        title,
        body,
        data: { type: 'friend_accepted', module: 'friends', userId: meId.toString() },
        channelId: 'messages',
      }, null);

      return res.status(200).json({
        status: 'friends',
        autoAccepted: true,
        requestId: reverseRequest._id,
        message: 'Friend request accepted!',
      });
    }

    // Check existing outgoing request
    let requestDoc = await FriendRequest.findOne({ from: meId, to: targetId });
    if (requestDoc) {
      if (requestDoc.status === 'pending') {
        return res.status(200).json({
          status: 'outgoing_pending',
          requestId: requestDoc._id,
          request: requestDoc,
          message: 'Friend request already pending.',
        });
      }
      requestDoc.status = 'pending';
      await requestDoc.save();
    } else {
      requestDoc = new FriendRequest({
        from: meId,
        to: targetId,
        status: 'pending',
      });
      await requestDoc.save();
    }

    const populatedPayload = {
      _id: requestDoc._id,
      status: requestDoc.status,
      createdAt: requestDoc.createdAt,
      user: formatPeer(meUser),
    };

    emitToUser(targetId, 'friend:request', { request: populatedPayload });

    const title = 'New Friend Request';
    const body = `${req.user.name || 'A student'} (${extractRollNumber(meUser)}) sent you a friend request.`;
    await createAppNotification({
      userId: targetId,
      type: 'friend_request',
      module: 'friends',
      title,
      body,
      refId: requestDoc._id,
      actor: meId,
      data: { type: 'friend_request', module: 'friends', requestId: requestDoc._id.toString() },
      skipPush: true,
    });
    await sendPush([targetId], {
      title,
      body,
      data: { type: 'friend_request', module: 'friends', requestId: requestDoc._id.toString() },
      channelId: 'messages',
    }, null);

    res.status(201).json({
      status: 'outgoing_pending',
      requestId: requestDoc._id,
      request: requestDoc,
      message: 'Friend request sent!',
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/friends/accept/:requestId
exports.acceptFriendRequest = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const { requestId } = req.params;
    if (!mongoose.isValidObjectId(requestId)) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const requestDoc = await FriendRequest.findById(requestId);
    if (!requestDoc) {
      return res.status(404).json({ error: 'Friend request not found.' });
    }
    if (requestDoc.to.toString() !== meId.toString()) {
      return res.status(403).json({ error: 'You are not authorized to accept this request.' });
    }
    if (requestDoc.status !== 'pending') {
      return res.status(400).json({ error: `Friend request is already ${requestDoc.status}.` });
    }

    const [fromDoc, toDoc] = await Promise.all([
      User.findById(requestDoc.from).select('blockedUsers').lean(),
      User.findById(requestDoc.to).select('blockedUsers').lean(),
    ]);
    const isBlocked =
      fromDoc?.blockedUsers?.some((b) => b.toString() === requestDoc.to.toString()) ||
      toDoc?.blockedUsers?.some((b) => b.toString() === requestDoc.from.toString());
    if (isBlocked) {
      return res.status(403).json({ error: 'Cannot accept friend request due to block settings.' });
    }

    requestDoc.status = 'accepted';
    await requestDoc.save();

    await Promise.all([
      User.updateOne({ _id: requestDoc.from }, { $addToSet: { friends: requestDoc.to } }),
      User.updateOne({ _id: requestDoc.to }, { $addToSet: { friends: requestDoc.from } }),
      Conversation.updateMany(
        {
          isGroup: { $ne: true },
          participants: { $all: [requestDoc.from, requestDoc.to], $size: 2 },
          requestStatus: 'pending',
        },
        { $set: { requestStatus: 'active', requestedBy: null } }
      ),
    ]);

    emitToUser(requestDoc.from, 'conversation:request_accepted', {
      participants: [requestDoc.from.toString(), requestDoc.to.toString()],
    });
    emitToUser(requestDoc.to, 'conversation:request_accepted', {
      participants: [requestDoc.from.toString(), requestDoc.to.toString()],
    });

    const [fromUser, toUser] = await Promise.all([
      User.findById(requestDoc.from).select('name rollNumber email avatarUrl department yearOfStudy communityRating').lean(),
      User.findById(requestDoc.to).select('name rollNumber email avatarUrl department yearOfStudy communityRating').lean(),
    ]);

    emitToUser(requestDoc.from, 'friend:accepted', {
      requestId: requestDoc._id.toString(),
      user: formatPeer(toUser),
    });
    emitToUser(requestDoc.to, 'friend:accepted', {
      requestId: requestDoc._id.toString(),
      user: formatPeer(fromUser),
    });

    const title = 'Friend Request Accepted';
    const body = `${toUser?.name || req.user.name || 'Your peer'} accepted your friend request!`;
    await createAppNotification({
      userId: requestDoc.from,
      type: 'friend_accepted',
      module: 'friends',
      title,
      body,
      refId: requestDoc._id,
      actor: meId,
      data: { type: 'friend_accepted', module: 'friends', userId: meId.toString() },
      skipPush: true,
    });
    await sendPush([requestDoc.from], {
      title,
      body,
      data: { type: 'friend_accepted', module: 'friends', userId: meId.toString() },
      channelId: 'messages',
    }, null);

    res.status(200).json({ message: 'Friend request accepted!', request: requestDoc });
  } catch (err) {
    next(err);
  }
};

// POST /api/friends/decline/:requestId
exports.declineFriendRequest = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const { requestId } = req.params;
    if (!mongoose.isValidObjectId(requestId)) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const requestDoc = await FriendRequest.findById(requestId);
    if (!requestDoc) {
      return res.status(404).json({ error: 'Friend request not found.' });
    }
    if (requestDoc.to.toString() !== meId.toString()) {
      return res.status(403).json({ error: 'You are not authorized to decline this request.' });
    }

    requestDoc.status = 'declined';
    await requestDoc.save();

    res.status(200).json({ message: 'Friend request declined.' });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/friends/request/:requestId - Cancel outgoing request
exports.cancelFriendRequest = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const { requestId } = req.params;
    if (!mongoose.isValidObjectId(requestId)) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const requestDoc = await FriendRequest.findById(requestId);
    if (!requestDoc) {
      return res.status(404).json({ error: 'Friend request not found.' });
    }
    if (requestDoc.from.toString() !== meId.toString()) {
      return res.status(403).json({ error: 'You are not authorized to cancel this request.' });
    }

    await FriendRequest.deleteOne({ _id: requestDoc._id });
    res.status(200).json({ message: 'Friend request cancelled.' });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/friends/:userId - Unfriend
exports.unfriend = async (req, res, next) => {
  try {
    const meId = req.user._id;
    const targetId = req.params.userId;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (targetId.toString() === meId.toString()) {
      return res.status(400).json({ error: 'Cannot unfriend yourself.' });
    }

    await Promise.all([
      User.updateOne({ _id: meId }, { $pull: { friends: targetId } }),
      User.updateOne({ _id: targetId }, { $pull: { friends: meId } }),
      FriendRequest.deleteMany({
        $or: [
          { from: meId, to: targetId },
          { from: targetId, to: meId },
        ],
      }),
    ]);

    emitToUser(meId, 'friend:removed', { userId: targetId.toString() });
    emitToUser(targetId, 'friend:removed', { userId: meId.toString() });

    res.status(200).json({ message: 'Removed from friends list.' });
  } catch (err) {
    next(err);
  }
};
