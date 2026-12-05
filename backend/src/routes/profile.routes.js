const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const { uploadImageBuffer, deleteCloudinaryImage } = require('../services/cloudinary.service');
const { createAppNotification } = require('../services/push.service');

const User = require('../models/User');
const Ride = require('../models/Ride');
const RideRequest = require('../models/RideRequest');
const Hostel = require('../models/Hostel');
const Book = require('../models/Book');
const TechItem = require('../models/TechItem');
const FYPPost = require('../models/FYPPost');
const CodingQuestion = require('../models/CodingQuestion');
const StudyResource = require('../models/StudyResource');
const Review = require('../models/Review');
const BannedEmail = require('../models/BannedEmail');
const StudyGroup = require('../models/StudyGroup');
const Conversation = require('../models/Conversation');
const SavedSearch = require('../models/SavedSearch');
const Notification = require('../models/Notification');
const FriendRequest = require('../models/FriendRequest');

// Pakistani phone regex and normalizer
const isValidPakistaniPhone = (val) => {
  if (typeof val !== 'string') return false;
  const cleaned = val.trim();
  return /^((\+92|92)?3[0-9]{2}-?[0-9]{7}|03[0-9]{2}-?[0-9]{7})$/.test(cleaned);
};

const normalizePakistaniPhone = (val) => {
  if (!val || typeof val !== 'string') return '';
  const digits = val.replace(/\D/g, '');
  if (digits.startsWith('923') && digits.length === 12) {
    return '0' + digits.slice(2, 4) + '-' + digits.slice(4);
  }
  if (digits.startsWith('03') && digits.length === 11) {
    return digits.slice(0, 4) + '-' + digits.slice(4);
  }
  if (digits.startsWith('3') && digits.length === 10) {
    return '0' + digits.slice(0, 3) + '-' + digits.slice(3);
  }
  return val.trim();
};

// Image magic bytes checker
const isValidImageBuffer = (buffer) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return true;
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return true;
  // GIF: 47 49 46 38 ("GIF8")
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true;
  // WebP: RIFF .... WEBP
  if (buffer.length >= 12 &&
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return true;
  }
  return false;
};

// Shared live stats computation across Books, Tech, Hostels, Rides, and Academic posts
const computeUserProfileStats = async (userId) => {
  const [
    ridesCompleted,
    ridesCreated,
    hostelsCount,
    booksCount,
    techCount,
    fypCount,
    codingCount,
    resourcesCount,
    studyGroupsCount,
    booksSold,
    techSold,
  ] = await Promise.all([
    Ride.countDocuments({ driver: userId, status: 'completed', isDeleted: { $ne: true } }),
    Ride.countDocuments({ driver: userId, isDeleted: { $ne: true } }),
    Hostel.countDocuments({ owner: userId, isDeleted: { $ne: true } }),
    Book.countDocuments({ seller: userId, isDeleted: { $ne: true } }),
    TechItem.countDocuments({ seller: userId, isDeleted: { $ne: true } }),
    FYPPost.countDocuments({ author: userId, isDeleted: { $ne: true } }),
    CodingQuestion.countDocuments({ author: userId, isDeleted: { $ne: true } }),
    StudyResource.countDocuments({ uploader: userId, isDeleted: { $ne: true } }),
    StudyGroup.countDocuments({ createdBy: userId, isActive: { $ne: false }, isDeleted: { $ne: true } }),
    Book.countDocuments({ seller: userId, status: 'sold', isDeleted: { $ne: true } }),
    TechItem.countDocuments({ seller: userId, status: 'sold', isDeleted: { $ne: true } }),
  ]);

  const academicCount = fypCount + codingCount + resourcesCount + studyGroupsCount;
  const postsCount = booksCount + techCount + hostelsCount + ridesCreated + academicCount;
  const itemsSold = booksSold + techSold;
  const totalListings = ridesCreated + hostelsCount + booksCount + techCount;

  return {
    rides: ridesCompleted,
    ridesCompleted,
    ridesCreated,
    hostels: hostelsCount,
    books: booksCount,
    tech: techCount,
    academic: academicCount,
    posts: postsCount,
    postsCount,
    totalPosts: postsCount,
    itemsSold,
    totalListings,
  };
};

// GET /api/profile, GET /api/profile/me, and GET /api/users/me - get current user profile details & live stats
const handleGetMyProfile = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [user, stats, receivedReviews] = await Promise.all([
      User.findById(userId).select('-passwordHash').lean(),
      computeUserProfileStats(userId),
      Review.find({ target: userId, isActive: true }).select('rating').lean()
    ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const reviewCount = receivedReviews.length;
    const avgRating = reviewCount > 0 
      ? receivedReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviewCount 
      : 0;
    const roundedRating = Math.round(avgRating * 10) / 10;
    if (user.communityRating !== roundedRating) {
      user.communityRating = roundedRating;
      await User.findByIdAndUpdate(userId, { $set: { communityRating: roundedRating } });
    }

    res.status(200).json({
      user,
      postsCount: stats.postsCount,
      totalPosts: stats.postsCount,
      stats,
      reviewCount
    });
  } catch (err) {
    next(err);
  }
};

router.get('/', protect, handleGetMyProfile);
router.get('/me', protect, handleGetMyProfile);

// PUT /api/profile/me - update profile details with strict validation and rejection of unauthorized fields
router.put('/me', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const allowedFields = [
      'name',
      'department',
      'yearOfStudy',
      'phone',
      'gender',
      'emergencyContactName',
      'emergencyContactPhone',
      'privacySettings',
      'avatarUrl'
    ];

    // Reject unknown or unauthorized fields (role, status, passwordHash, isDeleted, expoPushToken, notificationSettings, etc.)
    const bodyKeys = Object.keys(req.body);
    for (const key of bodyKeys) {
      if (!allowedFields.includes(key)) {
        return res.status(400).json({ error: `Field '${key}' is not allowed or unrecognized.` });
      }
    }

    const { 
      name, 
      department, 
      yearOfStudy, 
      phone, 
      gender,
      emergencyContactName,
      emergencyContactPhone,
      avatarUrl, 
      privacySettings
    } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 3 || name.trim().length > 50) {
        return res.status(400).json({ error: 'Name must be between 3 and 50 characters long.' });
      }
      user.name = name.trim();
    }

    if (department !== undefined) {
      if (!['BCS', 'BSE', 'BEE', 'MBA', 'BBA', 'BSCS', 'other'].includes(department)) {
        return res.status(400).json({ error: 'Invalid department.' });
      }
      user.department = department;
    }

    if (yearOfStudy !== undefined) {
      if (!['1st Year', '2nd Year', '3rd Year', '4th Year'].includes(yearOfStudy)) {
        return res.status(400).json({ error: 'Invalid year of study.' });
      }
      user.yearOfStudy = yearOfStudy;
    }

    if (gender !== undefined) {
      if (!['male', 'female', 'other', 'unspecified'].includes(gender)) {
        return res.status(400).json({ error: 'Invalid gender value.' });
      }
      user.gender = gender;
    }

    // Phone validation & normalization
    let nextPhone = user.phone || '';
    if (phone !== undefined) {
      if (phone && phone.trim() !== '') {
        if (!isValidPakistaniPhone(phone)) {
          return res.status(400).json({ error: 'Invalid phone format. Must be a valid Pakistani mobile number (03XX-XXXXXXX).' });
        }
        nextPhone = normalizePakistaniPhone(phone);
      } else {
        nextPhone = '';
      }
    }

    // Emergency Contact Phone validation & normalization
    let nextEmergencyPhone = user.emergencyContactPhone || '';
    if (emergencyContactPhone !== undefined) {
      if (emergencyContactPhone && emergencyContactPhone.trim() !== '') {
        if (!isValidPakistaniPhone(emergencyContactPhone)) {
          return res.status(400).json({ error: 'Invalid emergency contact phone format. Must be a valid Pakistani mobile number (03XX-XXXXXXX).' });
        }
        nextEmergencyPhone = normalizePakistaniPhone(emergencyContactPhone);
      } else {
        nextEmergencyPhone = '';
      }
    }

    // Emergency contact must not be the user's own number
    if (nextPhone && nextEmergencyPhone && nextPhone === nextEmergencyPhone) {
      return res.status(400).json({ error: 'Emergency contact phone cannot be your own phone number.' });
    }

    user.phone = nextPhone;
    user.emergencyContactPhone = nextEmergencyPhone;

    if (emergencyContactName !== undefined) {
      user.emergencyContactName = typeof emergencyContactName === 'string' ? emergencyContactName.trim() : '';
    }

    if (avatarUrl !== undefined) {
      if (avatarUrl) {
        const trimmedAvatarUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
        const normalizedUrl = /^http:\/\/res\.cloudinary\.com\//i.test(trimmedAvatarUrl)
          ? trimmedAvatarUrl.replace(/^http:\/\//i, 'https://')
          : trimmedAvatarUrl;
        const isCloudinaryUrl = normalizedUrl.startsWith('https://res.cloudinary.com/');
        let isLocalDevUploadUrl = false;
        if (process.env.NODE_ENV !== 'production') {
          try {
            const parsed = new URL(trimmedAvatarUrl);
            const requestHostname = (req.get('host') || '').split(':')[0].toLowerCase();
            const hostname = parsed.hostname.toLowerCase();
            const isLocalHostOrIp =
              hostname === 'localhost' ||
              hostname === '127.0.0.1' ||
              /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
            isLocalDevUploadUrl =
              (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
              /^\/uploads\/nestcu\/avatars\/[a-zA-Z0-9._-]+$/i.test(parsed.pathname) &&
              (isLocalHostOrIp || (Boolean(requestHostname) && hostname === requestHostname));
          } catch {
            isLocalDevUploadUrl = false;
          }
        }
        if (!isCloudinaryUrl && !isLocalDevUploadUrl) {
          return res.status(400).json({ error: 'Avatar URL must be a valid Cloudinary URL.' });
        }
        user.avatarUrl = normalizedUrl;
      } else {
        if (user.avatarUrl) {
          await deleteCloudinaryImage(user.avatarUrl);
        }
        user.avatarUrl = '';
      }
    }

    if (privacySettings && typeof privacySettings === 'object') {
      if (privacySettings.showPhone !== undefined) {
        user.privacySettings.showPhone = !!privacySettings.showPhone;
      }
      if (privacySettings.allowStrangerMessages !== undefined) {
        user.privacySettings.allowStrangerMessages = !!privacySettings.allowStrangerMessages;
      }
      if (privacySettings.hideMessagePreviews !== undefined) {
        user.privacySettings.hideMessagePreviews = !!privacySettings.hideMessagePreviews;
      }
    }

    await user.save();
    const updatedUser = await User.findById(userId).select('-passwordHash');

    res.status(200).json({ message: 'Profile updated successfully!', user: updatedUser });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/history - get transaction history filtered by module
router.get('/history', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { module, page = 1, limit = 20 } = req.query;
    const history = [];

    // 1. Fetch Rides
    if (!module || module === 'rides') {
      const rides = await Ride.find({ driver: userId }).sort({ createdAt: -1 });
      rides.forEach(r => {
        const destStr = typeof r.to === 'object' ? r.to?.address : (r.to || 'Destination');
        let statusLabel = 'Active';
        if (r.status === 'completed') statusLabel = 'Completed ✓';
        else if (r.status === 'cancelled') statusLabel = 'Cancelled ✗';
        else if (r.status === 'expired') statusLabel = 'Expired';

        history.push({
          _id: r._id,
          module: 'rides',
          title: `Ride to ${destStr}`,
          description: `Fare: ${r.fare ? `Rs. ${r.fare}` : 'Free'} · Seats left: ${r.seatsAvailable}`,
          date: r.createdAt,
          status: statusLabel,
          statusCode: r.status,
          isDeleted: r.isDeleted
        });
      });
    }

    // 2. Fetch Books
    if (!module || module === 'books') {
      const books = await Book.find({ seller: userId }).sort({ createdAt: -1 });
      books.forEach(b => {
        let statusLabel = 'Available';
        if (b.status === 'sold') statusLabel = 'Sold ✓';
        else if (b.status === 'unavailable' || b.isDeleted) statusLabel = 'Unavailable';

        history.push({
          _id: b._id,
          module: 'books',
          title: `Book: ${b.title}`,
          description: `Price: ${b.price ? `Rs. ${b.price}` : 'Exchange'} · Condition: ${b.condition}`,
          date: b.createdAt,
          status: statusLabel,
          statusCode: b.status,
          isDeleted: b.isDeleted
        });
      });
    }

    // 3. Fetch Tech Items
    if (!module || module === 'tech') {
      const tech = await TechItem.find({ seller: userId }).sort({ createdAt: -1 });
      tech.forEach(t => {
        let statusLabel = 'Available';
        if (t.status === 'sold') statusLabel = 'Sold ✓';
        else if (t.status === 'unavailable' || t.isDeleted) statusLabel = 'Unavailable';

        history.push({
          _id: t._id,
          module: 'tech',
          title: `Tech: ${t.title || t.name}`,
          description: `Price: Rs. ${t.price} · Category: ${t.category}`,
          date: t.createdAt,
          status: statusLabel,
          statusCode: t.status,
          isDeleted: t.isDeleted
        });
      });
    }

    // Sort combined history by date descending
    history.sort((a, b) => new Date(b.date) - new Date(a.date));

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
    const startIndex = (pageNum - 1) * limitNum;
    const paginatedHistory = history.slice(startIndex, startIndex + limitNum);
    const hasMore = startIndex + limitNum < history.length;

    res.status(200).json({ history: paginatedHistory, hasMore, total: history.length });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/activity - get user's own activity timeline (parallel .lean() queries)
router.get('/activity', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 20);

    const [rides, books, tech, hostels, fyp, coding] = await Promise.all([
      Ride.find({ driver: userId, isDeleted: { $ne: true } }).select('to createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      Book.find({ seller: userId, isDeleted: { $ne: true } }).select('title createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      TechItem.find({ seller: userId, isDeleted: { $ne: true } }).select('title name createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      Hostel.find({ owner: userId, isDeleted: { $ne: true } }).select('name createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      FYPPost.find({ author: userId, isDeleted: { $ne: true } }).select('title createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      CodingQuestion.find({ author: userId, isDeleted: { $ne: true } }).select('title createdAt').sort({ createdAt: -1 }).limit(10).lean()
    ]);

    const activity = [
      ...rides.map(r => {
        const destStr = typeof r.to === 'object' ? r.to?.address : (r.to || 'Destination');
        return { _id: r._id, entityId: r._id, itemId: r._id, entityType: 'ride', module: 'rides', text: `Offered a ride to ${destStr}`, date: r.createdAt };
      }),
      ...books.map(b => ({ _id: b._id, entityId: b._id, itemId: b._id, entityType: 'book', module: 'books', text: `Listed book "${b.title}" for sale`, date: b.createdAt })),
      ...tech.map(t => ({ _id: t._id, entityId: t._id, itemId: t._id, entityType: 'tech', module: 'tech', text: `Listed tech item "${t.title || t.name || 'Tech Item'}"`, date: t.createdAt })),
      ...hostels.map(h => ({ _id: h._id, entityId: h._id, itemId: h._id, entityType: 'hostel', module: 'hostels', text: `Listed hostel "${h.name}"`, date: h.createdAt })),
      ...fyp.map(f => ({ _id: f._id, entityId: f._id, itemId: f._id, entityType: 'fyp', module: 'fyp', text: `Posted FYP Idea: "${f.title}"`, date: f.createdAt })),
      ...coding.map(c => ({ _id: c._id, entityId: c._id, itemId: c._id, entityType: 'coding', module: 'coding', text: `Asked coding question: "${c.title}"`, date: c.createdAt }))
    ];

    activity.sort((a, b) => new Date(b.date) - new Date(a.date));
    res.status(200).json({ activity: activity.slice(0, limit) });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/listings - get user's active listings (parallel .lean() queries)
router.get('/listings', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 30);

    const [rides, hostels, books, tech] = await Promise.all([
      Ride.find({ driver: userId, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(limit).lean(),
      Hostel.find({ owner: userId, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(limit).lean(),
      Book.find({ seller: userId, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(limit).lean(),
      TechItem.find({ seller: userId, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(limit).lean()
    ]);

    const listings = [
      ...rides.map(r => ({ ...r, itemType: 'ride' })),
      ...hostels.map(h => ({ ...h, itemType: 'hostel' })),
      ...books.map(b => ({ ...b, itemType: 'book' })),
      ...tech.map(t => ({ ...t, itemType: 'tech' }))
    ];

    listings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.status(200).json({ listings: listings.slice(0, limit) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profile/notification-settings - update notification settings
router.put('/notification-settings', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { 
      rideUpdates, 
      newMessages, 
      bookInquiries, 
      techInquiries, 
      academicActivity, 
      announcements,
      quietHours
    } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (rideUpdates !== undefined) user.notificationSettings.rideUpdates = !!rideUpdates;
    if (newMessages !== undefined) user.notificationSettings.newMessages = !!newMessages;
    if (bookInquiries !== undefined) user.notificationSettings.bookInquiries = !!bookInquiries;
    if (techInquiries !== undefined) user.notificationSettings.techInquiries = !!techInquiries;
    if (academicActivity !== undefined) user.notificationSettings.academicActivity = !!academicActivity;
    if (announcements !== undefined) user.notificationSettings.announcements = !!announcements;

    if (quietHours && typeof quietHours === 'object') {
      if (quietHours.enabled !== undefined) {
        user.notificationSettings.quietHours.enabled = !!quietHours.enabled;
      }
      if (typeof quietHours.start === 'string') {
        user.notificationSettings.quietHours.start = quietHours.start;
      }
      if (typeof quietHours.end === 'string') {
        user.notificationSettings.quietHours.end = quietHours.end;
      }
    }

    await user.save();
    res.status(200).json({
      message: 'Notification settings updated successfully!',
      notificationSettings: user.notificationSettings
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/profile/me - soft delete (cascade anonymization & cancellation)
router.delete('/me', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { password } = req.body;

    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Current password is required to delete account.' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    // 1. If user was banned, preserve banned hash in BannedEmail
    if (user.status === 'banned' && user.email) {
      const emailHash = crypto.createHash('sha256').update(user.email.toLowerCase().trim()).digest('hex');
      await BannedEmail.findOneAndUpdate(
        { emailHash },
        { emailHash, reason: user.banReason || 'Banned account deleted', bannedAt: new Date() },
        { upsert: true }
      );
    }

    // 2. Cascade rides: cancel user's upcoming/active rides and notify passengers
    const activeDriverRides = await Ride.find({
      driver: userId,
      status: { $in: ['active', 'in_progress'] },
      isDeleted: false
    });

    for (const ride of activeDriverRides) {
      ride.status = 'cancelled';
      await ride.save();

      const passengerIds = (ride.passengers || [])
        .filter(p => p.status === 'confirmed' || p.status === 'pending')
        .map(p => p.user);

      for (const pId of passengerIds) {
        await createAppNotification({
          userId: pId,
          type: 'ride_cancelled',
          module: 'rides',
          title: 'Ride Cancelled',
          body: 'The ride was cancelled because the driver account was deleted.',
          refId: ride._id,
          actor: userId
        });
      }
    }

    // 3. Passenger rides: withdraw user from other rides & free seats
    const passengerRides = await Ride.find({
      'passengers.user': userId,
      status: { $in: ['active', 'in_progress'] }
    });

    for (const ride of passengerRides) {
      let seatsFreed = 0;
      ride.passengers = ride.passengers.map(p => {
        if (p.user && p.user.toString() === userId.toString()) {
          if (p.status === 'confirmed') seatsFreed += 1;
          p.status = 'cancelled';
        }
        return p;
      });
      ride.seatsAvailable = (ride.seatsAvailable || 0) + seatsFreed;
      await ride.save();
    }

    // Cancel pending ride requests
    await RideRequest.updateMany(
      { user: userId, status: { $in: ['pending', 'accepted'] } },
      { $set: { status: 'cancelled' } }
    );

    // 4. Soft-delete listings & posts
    await Hostel.updateMany({ owner: userId }, { $set: { isDeleted: true, status: 'inactive' } });
    await Book.updateMany({ seller: userId }, { $set: { isDeleted: true, status: 'unavailable' } });
    await TechItem.updateMany({ seller: userId }, { $set: { isDeleted: true, status: 'unavailable' } });
    await FYPPost.updateMany({ author: userId }, { $set: { isDeleted: true } });
    await CodingQuestion.updateMany({ author: userId }, { $set: { isDeleted: true } });

    // 5. Remove user from study groups & transfer leadership if creator
    const studyGroups = await StudyGroup.find({ members: userId });
    for (const group of studyGroups) {
      group.members = group.members.filter(m => m.toString() !== userId.toString());
      if (group.creator && group.creator.toString() === userId.toString()) {
        if (group.members.length > 0) {
          group.creator = group.members[0];
        } else {
          group.isActive = false;
        }
      }
      await group.save();
    }

    // 6. Hide conversations & clear saved searches
    await Conversation.updateMany({ participants: userId }, { $set: { isDeleted: true } });
    await SavedSearch.deleteMany({ user: userId });

    // 7. Delete avatar from Cloudinary
    if (user.avatarUrl) {
      await deleteCloudinaryImage(user.avatarUrl);
    }

    // 8. Anonymize user details & clear private info
    user.name = 'Deleted User';
    user.email = `deleted-user-${userId.toString()}@nestcu.app`;
    user.phone = '';
    user.gender = 'unspecified';
    user.emergencyContactName = '';
    user.emergencyContactPhone = '';
    user.roommateProfile = {
      isLooking: false,
      cleanliness: 'moderate',
      sleepSchedule: 'flexible',
      lifestyle: 'balanced',
      note: ''
    };
    user.expoPushToken = null;
    user.avatarUrl = '';
    user.notificationSettings = {
      rideUpdates: true,
      newMessages: true,
      bookInquiries: true,
      techInquiries: true,
      academicActivity: true,
      announcements: true,
      quietHours: { enabled: false, start: '22:00', end: '07:00' }
    };
    user.savedHostels = [];
    user.savedBooks = [];
    user.savedTech = [];
    user.savedResources = [];
    user.savedQuestions = [];
    user.savedFYP = [];
    user.passwordHash = 'deleted';
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.isActive = false;
    user.isDeleted = true;

    await user.save();

    res.status(200).json({ message: 'Account deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/blocked - get blocked users list
router.get('/blocked', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('blockedUsers', 'name avatarUrl department yearOfStudy');
    res.status(200).json({ blockedUsers: user.blockedUsers || [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/profile/:id/block - block a user
router.post('/:id/block', protect, async (req, res, next) => {
  try {
    const targetId = req.params.id;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (targetId.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'You cannot block yourself.' });
    }

    const user = await User.findById(req.user._id);
    if (!user.blockedUsers) user.blockedUsers = [];
    if (!user.blockedUsers.some(b => b.toString() === targetId.toString())) {
      user.blockedUsers.push(targetId);
      await user.save();
    }

    res.status(200).json({ message: 'User blocked successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/profile/:id/unblock (and DELETE /api/profile/:id/block) - unblock a user
const unblockHandler = async (req, res, next) => {
  try {
    const targetId = req.params.id;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const user = await User.findById(req.user._id);
    if (user.blockedUsers) {
      user.blockedUsers = user.blockedUsers.filter(b => b.toString() !== targetId.toString());
      await user.save();
    }

    res.status(200).json({ message: 'User unblocked successfully.' });
  } catch (err) {
    next(err);
  }
};
router.post('/:id/unblock', protect, unblockHandler);
router.delete('/:id/block', protect, unblockHandler);

// GET /api/profile/export - export all user data as JSON (rate limited & password protected)
router.post('/export', protect, async (req, res, next) => {
  try {
    const { password } = req.body;
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Current password is required to export data.' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const sanitizedUser = user.toObject();
    delete sanitizedUser.passwordHash;
    delete sanitizedUser.tokenVersion;

    const [rides, hostels, books, tech, posts, reviewsReceived, reviewsGiven, notifications] = await Promise.all([
      Ride.find({ driver: user._id, isDeleted: false }),
      Hostel.find({ owner: user._id, isDeleted: false }),
      Book.find({ seller: user._id, isDeleted: false }),
      TechItem.find({ seller: user._id, isDeleted: false }),
      FYPPost.find({ author: user._id, isDeleted: false }),
      Review.find({ target: user._id, isActive: true }),
      Review.find({ author: user._id, isActive: true }),
      Notification.find({ user: user._id, isDeleted: false })
    ]);

    res.status(200).json({
      exportedAt: new Date().toISOString(),
      user: sanitizedUser,
      listings: {
        rides,
        hostels,
        books,
        tech,
        posts
      },
      reviews: {
        received: reviewsReceived,
        given: reviewsGiven
      },
      notifications
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/saved - get all bookmarked / saved items
router.get('/saved', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path: 'savedResources',
        populate: { path: 'uploader', select: 'name email avatarUrl' }
      })
      .populate({
        path: 'savedQuestions',
        populate: { path: 'author', select: 'name email avatarUrl' }
      })
      .populate({
        path: 'savedFYP',
        populate: { path: 'author', select: 'name email avatarUrl' }
      })
      .populate('savedBooks')
      .populate('savedTech')
      .populate('savedHostels');

    const formatItems = (items, moduleName) => {
      return (items || []).map(item => {
        if (!item || item.isDeleted) {
          return {
            _id: item?._id || String(Math.random()),
            module: moduleName,
            title: item?.title || item?.name || 'Item no longer available',
            isAvailable: false,
            createdAt: item?.createdAt || new Date()
          };
        }
        return {
          ...item.toObject(),
          module: moduleName,
          isAvailable: true
        };
      });
    };

    res.status(200).json({
      resources: formatItems(user?.savedResources, 'resource'),
      questions: formatItems(user?.savedQuestions, 'question'),
      fyp: formatItems(user?.savedFYP, 'fyp'),
      books: formatItems(user?.savedBooks, 'books'),
      tech: formatItems(user?.savedTech, 'tech'),
      hostels: formatItems(user?.savedHostels, 'hostels')
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/profile/preferences - update user UI preferences (e.g., darkMode)
router.patch('/preferences', protect, async (req, res, next) => {
  try {
    const { darkMode } = req.body || {};
    if (typeof darkMode !== 'boolean') {
      return res.status(400).json({ error: 'darkMode must be a boolean.' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { 'preferences.darkMode': darkMode } },
      { new: true, runValidators: true }
    ).select('preferences');

    if (!updatedUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.status(200).json({
      message: 'Preferences updated successfully.',
      preferences: updatedUser.preferences || { darkMode },
      darkMode: Boolean(updatedUser.preferences?.darkMode)
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/:id - get public profile details (strict allowlist, privacy enforcement)
router.get('/:id', protect, async (req, res, next) => {
  try {
    const targetUserId = req.params.id;

    if (!targetUserId || !mongoose.isValidObjectId(targetUserId)) {
      return res.status(400).json({ error: 'Invalid or missing user ID.' });
    }

    const [targetUser, currentUser] = await Promise.all([
      User.findById(targetUserId).lean(),
      User.findById(req.user._id).select('blockedUsers friends').lean()
    ]);

    // If target is suspended, banned, inactive, or soft-deleted, return 404 Account unavailable
    if (!targetUser || targetUser.isDeleted || !targetUser.isActive || targetUser.status === 'banned' || targetUser.status === 'suspended') {
      return res.status(404).json({ error: 'Account unavailable.' });
    }

    // Check mutual blocking
    const isTargetBlockedByMe = currentUser?.blockedUsers?.some(b => b.toString() === targetUserId.toString());
    const amIBlockedByTarget = targetUser?.blockedUsers?.some(b => b.toString() === req.user._id.toString());
    if (isTargetBlockedByMe || amIBlockedByTarget) {
      return res.status(404).json({ error: 'Account unavailable.' });
    }

    const revLimit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const revFilter = { target: targetUserId, isActive: true };
    if (req.query.before && mongoose.isValidObjectId(req.query.before)) {
      revFilter._id = { $lt: req.query.before };
    }

    const meIdStr = req.user._id.toString();
    const targetIdStr = targetUser._id.toString();
    const isSelf = meIdStr === targetIdStr;
    const myFriendsSet = new Set((currentUser?.friends || []).map(f => f.toString()));
    const targetFriendsArr = (targetUser.friends || []).map(f => f.toString());
    const mutualFriendsCount = isSelf
      ? 0
      : targetFriendsArr.filter(fid => myFriendsSet.has(fid)).length;

    const [stats, booksListings, techListings, allReviews, revItems, pendingFriendReq] = await Promise.all([
      computeUserProfileStats(targetUserId),
      Book.find({ seller: targetUserId, isDeleted: false, status: 'available' }).limit(3).lean(),
      TechItem.find({ seller: targetUserId, isDeleted: false, status: 'available' }).limit(3).lean(),
      Review.find({ target: targetUserId, isActive: true }).select('rating').lean(),
      Review.find(revFilter)
        .populate('author', 'name avatarUrl')
        .sort({ _id: -1 })
        .limit(revLimit + 1)
        .lean(),
      isSelf || myFriendsSet.has(targetIdStr)
        ? Promise.resolve(null)
        : FriendRequest.findOne({
            status: 'pending',
            $or: [
              { from: req.user._id, to: targetUserId },
              { from: targetUserId, to: req.user._id }
            ]
          }).lean()
    ]);

    let friendshipStatus = 'none';
    let friendRequestId = null;
    if (isSelf) {
      friendshipStatus = 'self';
    } else if (myFriendsSet.has(targetIdStr)) {
      friendshipStatus = 'friends';
    } else if (pendingFriendReq) {
      friendRequestId = pendingFriendReq._id;
      friendshipStatus = pendingFriendReq.from.toString() === meIdStr
        ? 'outgoing_pending'
        : 'incoming_pending';
    }

    const extractedRollNumber = targetUser.rollNumber
      ? String(targetUser.rollNumber).trim().toUpperCase()
      : (targetUser.email ? String(targetUser.email).split('@')[0].trim().toUpperCase() : '');
    const isVerifiedStudent = Boolean(
      typeof targetUser.email === 'string' && targetUser.email.toLowerCase().endsWith('@cuiatk.edu.pk')
    );

    const reviewCount = allReviews.length;
    const avgRating = reviewCount > 0 
      ? allReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / reviewCount 
      : 0;
    const roundedRating = Math.round(avgRating * 10) / 10;

    const hasMoreReviews = revItems.length > revLimit;
    const reviews = hasMoreReviews ? revItems.slice(0, revLimit) : revItems;

    // Strict allowlist: ONLY name, avatarUrl, rollNumber, department, yearOfStudy, communityRating, social metadata
    // NEVER email, privacySettings, gender, emergency contact, push token, status, role
    const responseUser = {
      _id: targetUser._id,
      name: targetUser.name,
      avatarUrl: targetUser.avatarUrl,
      rollNumber: extractedRollNumber,
      isVerifiedStudent,
      department: targetUser.department,
      yearOfStudy: targetUser.yearOfStudy,
      communityRating: roundedRating,
      friendsCount: targetFriendsArr.length,
      mutualFriendsCount,
      friendshipStatus,
      friendRequestId,
      isBlocked: false
    };

    // Return phone ONLY when that user's showPhone is true
    if (targetUser.privacySettings?.showPhone && targetUser.phone) {
      responseUser.phone = targetUser.phone;
    }

    res.status(200).json({
      user: responseUser,
      friendshipStatus,
      friendRequestId,
      mutualFriendsCount,
      friendsCount: targetFriendsArr.length,
      isBlocked: false,
      stats,
      listings: [
        ...booksListings.map(b => ({ ...b, itemType: 'book' })),
        ...techListings.map(t => ({ ...t, itemType: 'tech' }))
      ],
      reviews,
      hasMoreReviews,
      reviewCount
    });
  } catch (err) {
    next(err);
  }
});

// Shared avatar upload handler for POST /api/profile/upload and POST /api/users/avatar
const avatarUploadMiddleware = upload.fields([
  { name: 'photo', maxCount: 1 },
  { name: 'avatar', maxCount: 1 },
]);

const handleAvatarUpload = async (req, res) => {
  try {
    const uploadedFile =
      req.file ||
      req.files?.photo?.[0] ||
      req.files?.avatar?.[0] ||
      null;

    if (!uploadedFile || !uploadedFile.buffer) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    // Verify real image magic signatures
    if (!isValidImageBuffer(uploadedFile.buffer)) {
      return res.status(400).json({ error: 'Invalid file provided' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const previousAvatarUrl = user.avatarUrl;

    // Upload new avatar to Cloudinary first (with square face-detection crop) before removing old asset
    const url = await uploadImageBuffer(uploadedFile.buffer, {
      folder: 'nestcu/avatars',
      resource_type: 'image',
      transformation: [
        { width: 400, height: 400, crop: 'fill', gravity: 'face' }
      ]
    });

    if (!url || typeof url !== 'string' || !/^https:\/\//i.test(url)) {
      return res.status(502).json({ error: 'Avatar upload did not return a permanent Cloudinary URL.' });
    }

    const sanitizedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { avatarUrl: url } },
      { new: true }
    ).select('-passwordHash');

    if (previousAvatarUrl && previousAvatarUrl !== url) {
      await deleteCloudinaryImage(previousAvatarUrl).catch(() => {});
    }

    res.status(200).json({ url, avatarUrl: url, user: sanitizedUser });
  } catch (err) {
    if (err.code === 'CLOUDINARY_NOT_CONFIGURED' || err.status === 500) {
      console.error('Cloudinary configuration error during avatar upload:', err.detail || err.message);
      return res.status(500).json({ error: 'Image storage (Cloudinary) is not configured on server' });
    }
    if (err.message === 'Invalid image buffer provided' || err.message === 'Invalid file type') {
      return res.status(400).json({ error: 'Invalid file provided' });
    }
    console.error('Photo upload error:', err);
    return res.status(502).json({ error: 'Photo upload failed, please try again' });
  }
};

router.post('/upload', protect, avatarUploadMiddleware, handleAvatarUpload);
router.post('/avatar', protect, avatarUploadMiddleware, handleAvatarUpload);

// PUT /api/profile/push-token - register or clear expo push token
router.put('/push-token', protect, async (req, res, next) => {
  try {
    const { token } = req.body;
    
    if (!token) {
      await User.findByIdAndUpdate(req.user._id, { $set: { expoPushToken: null } });
      return res.status(200).json({ message: 'Push token cleared successfully' });
    }

    if (typeof token !== 'string') {
      return res.status(400).json({ error: 'Push token must be a string' });
    }

    const trimmed = token.trim();
    const isValidFormat = /^Expo(nent)?PushToken\[.+\]$/.test(trimmed);
    if (!isValidFormat) {
      return res.status(400).json({ error: 'Invalid push token format' });
    }

    await User.findByIdAndUpdate(req.user._id, { $set: { expoPushToken: trimmed } });
    res.status(200).json({ message: 'Push token updated successfully', token: trimmed });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/profile/push-token - clear push token
router.delete('/push-token', protect, async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $set: { expoPushToken: null } });
    res.status(200).json({ message: 'Push token cleared successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
