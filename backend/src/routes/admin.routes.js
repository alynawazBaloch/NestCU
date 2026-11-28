const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const User = require('../models/User');
const BannedEmail = require('../models/BannedEmail');
const crypto = require('crypto');
const Hostel = require('../models/Hostel');
const Book = require('../models/Book');
const TechItem = require('../models/TechItem');
const Ride = require('../models/Ride');
const Report = require('../models/Report');
const StudyResource = require('../models/StudyResource');
const FYPPost = require('../models/FYPPost');
const CodingQuestion = require('../models/CodingQuestion');
const CodingAnswer = require('../models/CodingAnswer');
const Message = require('../models/Message');
const SystemConfig = require('../models/SystemConfig');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const Announcement = require('../models/Announcement');
const { sendPushNotification } = require('../services/push.service');
const { emitToRoom } = require('../services/socket.service');

// Sanitizer helper - strictly strip sensitive fields
const sanitizeUser = (userObj) => {
  if (!userObj) return null;
  const doc = userObj.toObject ? userObj.toObject() : { ...userObj };
  delete doc.passwordHash;
  delete doc.refreshToken;
  delete doc.expoPushToken;
  delete doc.otp;
  delete doc.otpExpiresAt;
  delete doc.passwordResetToken;
  delete doc.passwordResetExpires;
  delete doc.testOtp;
  return doc;
};

// Audit Log recorder helper (writes exactly one audit log)
const recordAuditLog = async ({ adminId, action, targetType, targetId, reason = '', metadata = {} }) => {
  try {
    const log = new AuditLog({
      admin: adminId,
      action,
      targetType,
      targetId: targetId || null,
      reason: reason || '',
      metadata: metadata || {}
    });
    await log.save();
    return log;
  } catch (err) {
    console.error('Failed to save audit log:', err.message);
  }
};

// Reason validator helper (min 5 chars)
const isValidReason = (reason) => {
  return typeof reason === 'string' && reason.trim().length >= 5;
};

// Rate limiter for admin routes
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many admin requests, please try again later.' }
});

// Middleware to re-read user from DB directly to ensure fresh role and status
const requireAdmin = async (req, res, next) => {
  try {
    const freshUser = await User.findById(req.user._id);
    if (!freshUser || freshUser.isDeleted || freshUser.role !== 'admin' || freshUser.status === 'banned' || freshUser.status === 'suspended') {
      return res.status(403).json({ error: 'Only admins can perform this action' });
    }
    req.user = freshUser;
    next();
  } catch (err) {
    next(err);
  }
};

// In-memory stats cache (60s TTL)
let statsCache = null;
let statsCacheTime = 0;
const STATS_CACHE_TTL = 60 * 1000;

const invalidateStatsCache = () => {
  statsCache = null;
  statsCacheTime = 0;
};

// Apply auth middleware and rate limiting
router.use(adminLimiter);
router.use(protect);
router.use(requireAdmin);

// ==========================================
// 1. STATS & DASHBOARD
// ==========================================
router.get('/stats', async (req, res, next) => {
  try {
    if (statsCache && (Date.now() - statsCacheTime < STATS_CACHE_TTL) && !req.query.fresh) {
      return res.status(200).json(statsCache);
    }

    const totalUsers = await User.countDocuments({ isDeleted: false });
    
    // Users registered this week (past 7 days, excluding soft-deleted)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const usersThisWeek = await User.countDocuments({ createdAt: { $gte: sevenDaysAgo }, isDeleted: false });

    // Active listings definitions:
    // rides: active and future
    // hostels: approved
    // books: available
    // tech: available
    const ridesCount = await Ride.countDocuments({ status: 'active', date: { $gte: new Date() }, isDeleted: false });
    const hostelsCount = await Hostel.countDocuments({ status: 'approved', isDeleted: false });
    const booksCount = await Book.countDocuments({ status: 'available', isDeleted: false });
    const techCount = await TechItem.countDocuments({ status: 'available', isDeleted: false });
    const activeListings = ridesCount + hostelsCount + booksCount + techCount;

    // Pending hostels awaiting approval / re-review
    const pendingReviews = await Hostel.countDocuments({ status: { $in: ['pending', 're_review'] }, isDeleted: false });

    // Open reports
    const openReports = await Report.countDocuments({ status: 'pending', isDeleted: false });

    // 7-day registration line chart
    const registrationLineChart = [];
    for (let i = 6; i >= 0; i--) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      startOfDay.setDate(startOfDay.getDate() - i);
      const endOfDay = new Date(startOfDay);
      endOfDay.setDate(endOfDay.getDate() + 1);

      const count = await User.countDocuments({
        createdAt: { $gte: startOfDay, $lt: endOfDay },
        isDeleted: false
      });
      registrationLineChart.push(count);
    }

    const result = {
      totalUsers,
      usersThisWeek,
      activeListings,
      pendingReviews,
      openReports,
      registrationLineChart,
      listingsByModule: {
        rides: ridesCount,
        hostels: hostelsCount,
        books: booksCount,
        tech: techCount
      }
    };

    statsCache = result;
    statsCacheTime = Date.now();

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. HOSTEL MODERATION
// ==========================================

// GET /api/admin/hostels/pending - get pending and re-review hostels
router.get('/hostels/pending', async (req, res, next) => {
  try {
    const hostels = await Hostel.find({ status: { $in: ['pending', 're_review'] }, isDeleted: false })
      .populate('owner', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 });

    res.status(200).json({ hostels });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/hostels/:id/approve - approve pending hostel
router.put('/hostels/:id/approve', async (req, res, next) => {
  try {
    const hostel = await Hostel.findById(req.params.id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    hostel.status = 'approved';
    hostel.rejectionReason = null;
    hostel.changesRequestedNotes = null;
    await hostel.save();

    // Notify owner
    const notification = new Notification({
      user: hostel.owner,
      type: 'hostel_approved',
      title: 'Hostel Approved 🏢',
      body: `Your hostel listing "${hostel.name}" was approved and is now public!`,
      refId: hostel._id
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'approve_hostel',
      targetType: 'Hostel',
      targetId: hostel._id,
      reason: 'Hostel approved and published'
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: 'Hostel approved successfully.', hostel });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/hostels/:id/reject - reject pending hostel
router.put('/hostels/:id/reject', async (req, res, next) => {
  try {
    const { reason } = req.body;
    if (!isValidReason(reason)) {
      return res.status(400).json({ error: 'Rejection reason is required (minimum 5 characters).' });
    }

    const hostel = await Hostel.findById(req.params.id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    hostel.status = 'rejected';
    hostel.rejectionReason = reason.trim();
    hostel.isDeleted = true; // Reject soft deletes it
    await hostel.save();

    // Notify owner with reason
    const notification = new Notification({
      user: hostel.owner,
      type: 'hostel_rejected',
      title: 'Hostel Listing Rejected ❌',
      body: `Your hostel listing "${hostel.name}" was rejected. Reason: ${reason.trim()}`,
      refId: hostel._id
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'reject_hostel',
      targetType: 'Hostel',
      targetId: hostel._id,
      reason: reason.trim()
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: 'Hostel listing rejected.', hostel });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/hostels/:id/request-changes - request changes on hostel
router.put('/hostels/:id/request-changes', async (req, res, next) => {
  try {
    const { reason, notes } = req.body;
    const changeReason = reason || notes;
    if (!isValidReason(changeReason)) {
      return res.status(400).json({ error: 'Reason for requesting changes is required (minimum 5 characters).' });
    }

    const hostel = await Hostel.findById(req.params.id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    hostel.status = 'changes_requested';
    hostel.changesRequestedNotes = changeReason.trim();
    await hostel.save();

    // Notify owner
    const notification = new Notification({
      user: hostel.owner,
      type: 'hostel_changes_requested',
      title: 'Hostel Listing - Changes Requested 📝',
      body: `Please review requested changes for "${hostel.name}": ${changeReason.trim()}`,
      refId: hostel._id
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'request_changes_hostel',
      targetType: 'Hostel',
      targetId: hostel._id,
      reason: changeReason.trim()
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: 'Changes requested successfully.', hostel });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/hostels/bulk-approve - bulk approve multiple pending hostels
router.put('/hostels/bulk-approve', async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Array of hostel ids is required.' });
    }

    const hostels = await Hostel.find({ _id: { $in: ids }, status: { $in: ['pending', 're_review'] }, isDeleted: false });
    
    for (const hostel of hostels) {
      hostel.status = 'approved';
      hostel.rejectionReason = null;
      hostel.changesRequestedNotes = null;
      await hostel.save();

      const notification = new Notification({
        user: hostel.owner,
        type: 'hostel_approved',
        title: 'Hostel Approved 🏢',
        body: `Your hostel listing "${hostel.name}" was approved and is now public!`,
        refId: hostel._id
      });
      await notification.save();
    }

    await recordAuditLog({
      adminId: req.user._id,
      action: 'bulk_approve_hostels',
      targetType: 'Hostel',
      metadata: { count: hostels.length, ids }
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: `Successfully approved ${hostels.length} hostels.` });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. REPORTS & ACTIONABLE MODERATION
// ==========================================

// GET /api/admin/reports - list reports (emergency sorted to top)
router.get('/reports', async (req, res, next) => {
  try {
    const { status, module: moduleFilter } = req.query;
    let query = { isDeleted: false };
    if (status) {
      query.status = status;
    }
    if (moduleFilter) {
      query.module = moduleFilter;
    }

    const reports = await Report.find(query)
      .populate('reporter', 'name email avatarUrl')
      .populate('resolvedBy', 'name email')
      .populate('acknowledgedBy', 'name email');

    // Sort: priority === 'emergency' or type === 'safety_emergency' always first, then newest
    reports.sort((a, b) => {
      const aEmerg = a.priority === 'emergency' || a.type === 'safety_emergency';
      const bEmerg = b.priority === 'emergency' || b.type === 'safety_emergency';
      if (aEmerg && !bEmerg) return -1;
      if (bEmerg && !aEmerg) return 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    res.status(200).json({ reports });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/reports/:id/acknowledge - acknowledge SOS / safety emergency
router.put('/reports/:id/acknowledge', async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    report.acknowledgedBy = req.user._id;
    report.acknowledgedAt = new Date();
    await report.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'acknowledge_emergency',
      targetType: 'Report',
      targetId: report._id,
      reason: 'Admin acknowledged emergency report',
      metadata: { refId: report.refId, module: report.module }
    });

    emitToRoom('admin:alerts', 'admin:emergency_acknowledged', {
      reportId: report._id,
      acknowledgedBy: { _id: req.user._id, name: req.user.name },
      acknowledgedAt: report.acknowledgedAt
    });

    res.status(200).json({ message: 'Emergency report acknowledged.', report });
  } catch (err) {
    next(err);
  }
});

// Helper for soft deleting content across every module
const softDeleteItemAndNotify = async (moduleName, refId, reason) => {
  let item = null;
  let ownerId = null;
  let itemTitle = 'content';

  switch (moduleName) {
    case 'rides':
      item = await Ride.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        item.status = 'cancelled';
        await item.save();
        ownerId = item.driver;
        itemTitle = `Ride listing (${item.from} to ${item.to})`;
      }
      break;
    case 'hostels':
      item = await Hostel.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        item.status = 'rejected';
        await item.save();
        ownerId = item.owner;
        itemTitle = `Hostel listing "${item.name}"`;
      }
      break;
    case 'books':
      item = await Book.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        item.status = 'sold';
        await item.save();
        ownerId = item.seller;
        itemTitle = `Book listing "${item.title}"`;
      }
      break;
    case 'tech':
      item = await TechItem.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        item.status = 'sold';
        await item.save();
        ownerId = item.seller;
        itemTitle = `Tech listing "${item.title}"`;
      }
      break;
    case 'fyp':
      item = await FYPPost.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        await item.save();
        ownerId = item.author;
        itemTitle = `FYP post "${item.title}"`;
      }
      break;
    case 'coding':
      item = await CodingQuestion.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        await item.save();
        ownerId = item.author;
        itemTitle = `Coding question "${item.title}"`;
      } else {
        item = await CodingAnswer.findById(refId);
        if (item) {
          item.isDeleted = true;
          item.isActive = false;
          await item.save();
          ownerId = item.author;
          itemTitle = 'Coding answer';
        }
      }
      break;
    case 'resources':
      item = await StudyResource.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        await item.save();
        ownerId = item.uploader;
        itemTitle = `Study resource "${item.title}"`;
      }
      break;
    case 'messaging':
      item = await Message.findById(refId);
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        await item.save();
        ownerId = item.sender;
        itemTitle = 'Chat message';
      }
      break;
    default:
      break;
  }

  if (ownerId) {
    const notification = new Notification({
      user: ownerId,
      type: 'content_removed',
      title: 'Content Removed ⚠️',
      body: `Your ${itemTitle} was removed by moderation for violating community standards. Reason: ${reason}`,
      refId: refId
    });
    await notification.save();
  }

  return { item, ownerId, itemTitle };
};

// PUT /api/admin/reports/:id/resolve - resolve report with chosen action outcome
router.put('/reports/:id/resolve', async (req, res, next) => {
  try {
    const { action = 'none', reason, notes } = req.body;
    const finalReason = reason || notes;

    const report = await Report.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    // Action outcome validations
    if (action === 'remove_content') {
      if (!isValidReason(finalReason)) {
        return res.status(400).json({ error: 'Reason for content removal is required (minimum 5 characters).' });
      }
      await softDeleteItemAndNotify(report.module, report.refId, finalReason.trim());
    } else if (action === 'warn_user') {
      if (!isValidReason(finalReason)) {
        return res.status(400).json({ error: 'Warning reason is required (minimum 5 characters).' });
      }
      // Determine target user
      let targetUserId = report.type === 'user' ? report.refId : null;
      if (!targetUserId) {
        // Find owner of the reported entity
        const { ownerId } = await softDeleteItemAndNotify(report.module, report.refId, finalReason.trim());
        targetUserId = ownerId;
      }
      if (targetUserId) {
        const notification = new Notification({
          user: targetUserId,
          type: 'user_warning',
          title: 'Official Account Warning ⚠️',
          body: `You have received a warning from moderation regarding report #${String(report._id).slice(-6)}. Reason: ${finalReason.trim()}`
        });
        await notification.save();
      }
    } else if (action === 'suspend_user') {
      if (!isValidReason(finalReason)) {
        return res.status(400).json({ error: 'Suspension reason is required (minimum 5 characters).' });
      }
      let targetUserId = report.type === 'user' ? report.refId : null;
      if (targetUserId) {
        const u = await User.findById(targetUserId);
        if (u && u.role !== 'admin') {
          u.status = 'suspended';
          u.suspendedUntil = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
          u.banReason = finalReason.trim();
          await u.save();
        }
      }
    }

    report.status = 'resolved';
    report.resolvedBy = req.user._id;
    report.resolutionNotes = finalReason ? finalReason.trim() : 'Resolved by admin';
    report.outcomeAction = action;
    await report.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'resolve_report',
      targetType: 'Report',
      targetId: report._id,
      reason: report.resolutionNotes,
      metadata: { outcomeAction: action, module: report.module, refId: report.refId }
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: 'Report resolved successfully.', report });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/reports/:id/dismiss - dismiss report
router.put('/reports/:id/dismiss', async (req, res, next) => {
  try {
    const { notes } = req.body;
    const report = await Report.findById(req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    report.status = 'dismissed';
    report.resolvedBy = req.user._id;
    if (notes) {
      report.resolutionNotes = notes.trim();
    }
    await report.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'dismiss_report',
      targetType: 'Report',
      targetId: report._id,
      reason: notes ? notes.trim() : 'Dismissed by admin'
    });

    invalidateStatsCache();
    emitToRoom('admin:alerts', 'admin:stats_updated', {});

    res.status(200).json({ message: 'Report dismissed.', report });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/flagged/:module - get flagged items grouped by module
router.get('/flagged/:module', async (req, res, next) => {
  try {
    const { module: targetModule } = req.params;
    const validModules = ['rides', 'hostels', 'books', 'tech', 'fyp', 'coding', 'resources', 'messaging'];
    if (!validModules.includes(targetModule)) {
      return res.status(400).json({ error: 'Invalid module specified.' });
    }

    const reports = await Report.find({ module: targetModule, status: 'pending', isDeleted: false })
      .populate('reporter', 'name email avatarUrl')
      .sort({ createdAt: -1 });

    // Group reports by refId
    const entityMap = {};
    for (const rep of reports) {
      const key = rep.refId.toString();
      if (!entityMap[key]) {
        entityMap[key] = {
          refId: rep.refId,
          reportCount: 0,
          reports: []
        };
      }
      entityMap[key].reportCount += 1;
      entityMap[key].reports.push(rep);
    }

    const flaggedList = Object.values(entityMap);
    res.status(200).json({ flaggedList });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/content/:module/:id - direct content removal
router.delete('/content/:module/:id', async (req, res, next) => {
  try {
    const { module: moduleName, id } = req.params;
    const { reason, password } = req.body;

    if (!isValidReason(reason)) {
      return res.status(400).json({ error: 'Reason for content removal is required (minimum 5 characters).' });
    }

    // Password confirmation check for destructive action
    if (password) {
      const isMatch = await bcrypt.compare(password, req.user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid admin password confirmation.' });
      }
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(400).json({ error: 'Password confirmation required for content removal.' });
    }

    const { item, itemTitle } = await softDeleteItemAndNotify(moduleName, id, reason.trim());
    if (!item) {
      return res.status(404).json({ error: 'Content item not found.' });
    }

    await recordAuditLog({
      adminId: req.user._id,
      action: 'remove_content',
      targetType: moduleName,
      targetId: id,
      reason: reason.trim(),
      metadata: { itemTitle }
    });

    invalidateStatsCache();
    res.status(200).json({ message: `${itemTitle} removed successfully.` });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. USER MANAGEMENT & ACCESS CONTROL
// ==========================================

// GET /api/admin/users - search & filter with pagination
router.get('/users', async (req, res, next) => {
  try {
    const { status, role, department, yearOfStudy, q, page = 1, limit = 20 } = req.query;
    let query = { isDeleted: false };
    
    if (status) {
      query.status = status;
    }
    if (role) {
      query.role = role;
    }
    if (department) {
      query.department = department;
    }
    if (yearOfStudy) {
      query.yearOfStudy = yearOfStudy;
    }
    if (q) {
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } }
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [total, rawUsers] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .select('name email avatarUrl department yearOfStudy role status verified createdAt suspendedUntil banReason')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
    ]);

    const users = rawUsers.map(sanitizeUser);

    res.status(200).json({
      users,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/users/:id - upgraded user detail modal data
router.get('/users/:id', async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('name email avatarUrl department yearOfStudy role status verified createdAt suspendedUntil banReason');
    
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Parallel fetch of module listings and moderation history
    const [
      ridesCount,
      hostelsCount,
      booksCount,
      techCount,
      warnings,
      reportsAgainstCount,
      reportsFiledCount,
      auditHistory
    ] = await Promise.all([
      Ride.countDocuments({ driver: user._id, isDeleted: false }),
      Hostel.countDocuments({ owner: user._id, isDeleted: false }),
      Book.countDocuments({ seller: user._id, isDeleted: false }),
      TechItem.countDocuments({ seller: user._id, isDeleted: false }),
      Notification.find({ user: user._id, type: 'user_warning' }).select('createdAt body').sort({ createdAt: -1 }),
      Report.countDocuments({ refId: user._id, isDeleted: false }),
      Report.countDocuments({ reporter: user._id, isDeleted: false }),
      AuditLog.find({ targetId: user._id, targetType: 'User' }).select('action reason createdAt').sort({ createdAt: -1 })
    ]);

    const warningsCount = warnings.length;
    const isRepeatOffender = warningsCount >= 3;

    res.status(200).json({
      user: sanitizeUser(user),
      listingsCount: {
        rides: ridesCount,
        hostels: hostelsCount,
        books: booksCount,
        tech: techCount
      },
      warningsCount,
      warnings,
      isRepeatOffender,
      reportsAgainstCount,
      reportsFiledCount,
      auditHistory
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/users/:id/warn - send warning notification
router.put('/users/:id/warn', async (req, res, next) => {
  try {
    const { reason } = req.body;
    if (!isValidReason(reason)) {
      return res.status(400).json({ error: 'Warning reason is required (minimum 5 characters).' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Guards: cannot warn self or another admin
    if (req.user._id.toString() === user._id.toString()) {
      return res.status(403).json({ error: 'Admins cannot perform moderation actions on themselves.' });
    }
    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Cannot perform moderation actions on another admin.' });
    }

    const notification = new Notification({
      user: user._id,
      type: 'user_warning',
      title: 'Official Account Warning ⚠️',
      body: `You have received a warning from the moderation team. Reason: ${reason.trim()}`
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'warn_user',
      targetType: 'User',
      targetId: user._id,
      reason: reason.trim()
    });

    res.status(200).json({ message: 'Warning sent to user successfully.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/users/:id/suspend - suspend user
router.put('/users/:id/suspend', async (req, res, next) => {
  try {
    const { days, reason } = req.body;
    if (!days || parseInt(days, 10) <= 0) {
      return res.status(400).json({ error: 'Suspension duration in days is required.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Guards: cannot suspend self or another admin
    if (req.user._id.toString() === user._id.toString()) {
      return res.status(403).json({ error: 'Admins cannot perform moderation actions on themselves.' });
    }
    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Cannot perform moderation actions on another admin.' });
    }

    user.status = 'suspended';
    user.suspendedUntil = new Date(Date.now() + parseInt(days, 10) * 24 * 60 * 60 * 1000);
    user.banReason = reason ? reason.trim() : 'Suspended by admin moderation.';
    await user.save();

    const notification = new Notification({
      user: user._id,
      type: 'user_suspended',
      title: 'Account Suspended 🚫',
      body: `Your account has been suspended for ${days} days. Reason: ${user.banReason}`
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'suspend_user',
      targetType: 'User',
      targetId: user._id,
      reason: user.banReason,
      metadata: { days: parseInt(days, 10), suspendedUntil: user.suspendedUntil }
    });

    res.status(200).json({ message: 'User suspended successfully.', user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/users/:id/ban - ban user permanently
router.put('/users/:id/ban', async (req, res, next) => {
  try {
    const { reason, password } = req.body;
    if (!isValidReason(reason)) {
      return res.status(400).json({ error: 'Reason for ban is required (minimum 5 characters).' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Guards: cannot ban self or another admin
    if (req.user._id.toString() === user._id.toString()) {
      return res.status(403).json({ error: 'Admins cannot perform moderation actions on themselves.' });
    }
    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Cannot perform moderation actions on another admin.' });
    }

    // Password confirmation check for destructive action
    if (password) {
      const isMatch = await bcrypt.compare(password, req.user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid admin password confirmation.' });
      }
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(400).json({ error: 'Password confirmation required for banning user.' });
    }

    user.status = 'banned';
    user.banReason = reason.trim();
    await user.save();

    // Store email hash in BannedEmail to prevent re-registration even after account deletion
    if (user.email) {
      const emailHash = crypto.createHash('sha256').update(user.email.toLowerCase().trim()).digest('hex');
      await BannedEmail.findOneAndUpdate(
        { emailHash },
        { emailHash, reason: reason.trim(), bannedAt: new Date() },
        { upsert: true }
      );
    }

    const notification = new Notification({
      user: user._id,
      type: 'user_banned',
      title: 'Account Permanently Banned ❌',
      body: `Your account has been permanently banned from NestCU. Reason: ${reason.trim()}`
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'ban_user',
      targetType: 'User',
      targetId: user._id,
      reason: reason.trim()
    });

    res.status(200).json({ message: 'User banned permanently.', user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/users/:id/reinstate - reverse suspension or ban
router.put('/api/admin/users/:id/reinstate', async (req, res, next) => {
  // Aliased below as router.put('/users/:id/reinstate')
});

router.put('/users/:id/reinstate', async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Guards
    if (req.user._id.toString() === user._id.toString()) {
      return res.status(403).json({ error: 'Admins cannot perform moderation actions on themselves.' });
    }
    if (user.role === 'admin') {
      return res.status(403).json({ error: 'Cannot perform moderation actions on another admin.' });
    }

    const previousStatus = user.status;
    user.status = 'active';
    user.suspendedUntil = null;
    user.banReason = null;
    await user.save();

    // Notify user
    const notification = new Notification({
      user: user._id,
      type: 'user_reinstated',
      title: 'Account Reinstated ✅',
      body: 'Your account has been reinstated by the moderation team. You now have full access to NestCU.'
    });
    await notification.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'reinstate_user',
      targetType: 'User',
      targetId: user._id,
      reason: req.body.reason ? req.body.reason.trim() : 'Account reinstated by admin',
      metadata: { previousStatus }
    });

    res.status(200).json({ message: 'User reinstated successfully.', user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/users/:id/role - guarded role change (super admin only)
router.put('/users/:id/role', async (req, res, next) => {
  try {
    const { role, password } = req.body;
    if (!['admin', 'student'].includes(role)) {
      return res.status(400).json({ error: 'Role must be either "admin" or "student".' });
    }

    // Super admin check: only the oldest admin by createdAt can manage admin roles
    const primaryAdmin = await User.findOne({ role: 'admin', isDeleted: false }).sort({ createdAt: 1 });
    if (!primaryAdmin || req.user._id.toString() !== primaryAdmin._id.toString()) {
      return res.status(403).json({ error: 'Only the primary administrator can manage admin roles.' });
    }

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Guard: Never let the last admin be demoted
    if (targetUser.role === 'admin' && role !== 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin', isDeleted: false });
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot demote the last remaining admin.' });
      }
    }

    // Password confirmation check for destructive action
    if (password) {
      const isMatch = await bcrypt.compare(password, req.user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid admin password confirmation.' });
      }
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(400).json({ error: 'Password confirmation required for role changes.' });
    }

    const oldRole = targetUser.role;
    targetUser.role = role;
    await targetUser.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'change_role',
      targetType: 'User',
      targetId: targetUser._id,
      metadata: { oldRole, newRole: role }
    });

    res.status(200).json({ message: `User role updated to ${role}.`, user: sanitizeUser(targetUser) });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. AUDIT TRAIL
// ==========================================

// GET /api/admin/audit-log - read-only paginated audit log
router.get('/audit-log', async (req, res, next) => {
  try {
    const { admin, action, targetType, startDate, endDate, page = 1, limit = 20 } = req.query;
    let query = {};

    if (admin) query.admin = admin;
    if (action) query.action = action;
    if (targetType) query.targetType = targetType;
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [total, rawLogs] = await Promise.all([
      AuditLog.countDocuments(query),
      AuditLog.find(query)
        .populate('admin', 'name email avatarUrl')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
    ]);

    const logs = rawLogs.map(log => {
      const item = log.toObject();
      if (item.admin) item.admin = sanitizeUser(item.admin);
      return item;
    });

    res.status(200).json({
      logs,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. ANNOUNCEMENTS
// ==========================================

// POST /api/admin/announcements - dispatch platform announcement
router.post('/announcements', async (req, res, next) => {
  try {
    const { title, body, audience = 'all', department, yearOfStudy } = req.body;
    
    if (!title || typeof title !== 'string' || title.trim().length < 3) {
      return res.status(400).json({ error: 'Announcement title is required (minimum 3 characters).' });
    }
    if (!body || typeof body !== 'string' || body.trim().length < 5) {
      return res.status(400).json({ error: 'Announcement body is required (minimum 5 characters).' });
    }
    if (!['all', 'department', 'year'].includes(audience)) {
      return res.status(400).json({ error: 'Audience must be "all", "department", or "year".' });
    }

    let userQuery = { isDeleted: false, status: { $ne: 'banned' } };
    if (audience === 'department') {
      if (!department) return res.status(400).json({ error: 'Department is required for department audience.' });
      userQuery.department = department;
    } else if (audience === 'year') {
      if (!yearOfStudy) return res.status(400).json({ error: 'Year of study is required for year audience.' });
      userQuery.yearOfStudy = yearOfStudy;
    }

    const targetUsers = await User.find(userQuery).select('_id notificationSettings expoPushToken');
    
    // Respect announcements notification preference
    const eligibleUsers = targetUsers.filter(u => {
      if (u.notificationSettings && u.notificationSettings.announcements === false) {
        return false;
      }
      return true;
    });

    // Create in-app notifications in batch
    const notificationsToInsert = eligibleUsers.map(u => ({
      user: u._id,
      type: 'announcement',
      title: title.trim(),
      body: body.trim()
    }));

    if (notificationsToInsert.length > 0) {
      await Notification.insertMany(notificationsToInsert);
    }

    // Dispatch Expo push notifications in chunks of 100
    const eligibleUserIds = eligibleUsers.map(u => u._id);
    if (eligibleUserIds.length > 0) {
      await sendPushNotification(eligibleUserIds, {
        title: `📢 ${title.trim()}`,
        body: body.trim(),
        data: { type: 'announcement' },
        priority: 'high'
      }, 'announcements');
    }

    // Save announcement record
    const announcement = new Announcement({
      title: title.trim(),
      body: body.trim(),
      sender: req.user._id,
      audience,
      targetDepartment: department || null,
      targetYear: yearOfStudy || null,
      recipientCount: eligibleUsers.length
    });
    await announcement.save();

    await recordAuditLog({
      adminId: req.user._id,
      action: 'announcement',
      targetType: 'Announcement',
      targetId: announcement._id,
      reason: `Dispatched to ${eligibleUsers.length} users (${audience})`,
      metadata: { audience, recipientCount: eligibleUsers.length }
    });

    res.status(201).json({
      message: 'Announcement dispatched successfully.',
      announcement,
      recipientCount: eligibleUsers.length
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/announcements - announcement history list
router.get('/announcements', async (req, res, next) => {
  try {
    const announcements = await Announcement.find()
      .populate('sender', 'name email avatarUrl')
      .sort({ createdAt: -1 });

    const sanitized = announcements.map(a => {
      const doc = a.toObject();
      if (doc.sender) doc.sender = sanitizeUser(doc.sender);
      return doc;
    });

    res.status(200).json({ announcements: sanitized });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 7. EXAM WEEK & ACADEMIC CONTROLS
// ==========================================

// GET /api/admin/exam-week - get exam week config
router.get('/exam-week', async (req, res, next) => {
  try {
    let config = await SystemConfig.findOne({ key: 'examWeekMode' });
    if (!config) {
      config = new SystemConfig({ key: 'examWeekMode', value: false });
      await config.save();
    }
    res.status(200).json({ examWeekMode: config.value });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/exam-week - update exam week config
router.put('/exam-week', async (req, res, next) => {
  try {
    const { examWeekMode } = req.body;
    if (examWeekMode === undefined) {
      return res.status(400).json({ error: 'examWeekMode boolean is required.' });
    }

    let config = await SystemConfig.findOne({ key: 'examWeekMode' });
    if (!config) {
      config = new SystemConfig({ key: 'examWeekMode', value: !!examWeekMode });
    } else {
      config.value = !!examWeekMode;
    }
    await config.save();

    invalidateStatsCache();

    // Broadcast config update immediately so student devices see banner live
    emitToRoom('student:announcements', 'system:exam_week_mode', { examWeekMode: config.value });

    await recordAuditLog({
      adminId: req.user._id,
      action: 'toggle_exam_week',
      targetType: 'SystemConfig',
      reason: `Exam week mode set to ${config.value}`
    });

    res.status(200).json({ message: 'Exam week mode updated.', examWeekMode: config.value });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/resources/:id/recommend - recommend study resource
router.put('/resources/:id/recommend', async (req, res, next) => {
  try {
    const isRecommended = req.body.isRecommended !== undefined ? req.body.isRecommended : true;
    const resource = await StudyResource.findByIdAndUpdate(
      req.params.id,
      { isRecommended },
      { new: true }
    );

    if (!resource) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    await recordAuditLog({
      adminId: req.user._id,
      action: 'recommend_resource',
      targetType: 'StudyResource',
      targetId: resource._id,
      metadata: { isRecommended }
    });

    res.status(200).json({ resource });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/posts/:id/pin - pin a post (StudyResource or FYPPost)
router.put('/posts/:id/pin', async (req, res, next) => {
  try {
    const isPinned = req.body.isPinned !== undefined ? req.body.isPinned : true;
    
    // Try to find in StudyResource first
    let resource = await StudyResource.findById(req.params.id);
    if (resource) {
      resource.isPinned = isPinned;
      await resource.save();

      await recordAuditLog({
        adminId: req.user._id,
        action: isPinned ? 'pin_post' : 'unpin_post',
        targetType: 'StudyResource',
        targetId: resource._id,
        metadata: { isPinned }
      });

      return res.status(200).json({ message: 'Resource pinned successfully.', resource });
    }

    // Try to find in FYPPost
    let post = await FYPPost.findById(req.params.id);
    if (post) {
      post.set('isPinned', isPinned, { strict: false });
      await post.save();

      await recordAuditLog({
        adminId: req.user._id,
        action: isPinned ? 'pin_post' : 'unpin_post',
        targetType: 'FYPPost',
        targetId: post._id,
        metadata: { isPinned }
      });

      return res.status(200).json({ message: 'Post pinned successfully.', post });
    }

    res.status(404).json({ error: 'Post or Resource not found.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/academic/posts/:id - remove academic post
router.delete('/academic/posts/:id', async (req, res, next) => {
  try {
    const { reason } = req.body;
    if (!isValidReason(reason)) {
      return res.status(400).json({ error: 'Reason for post removal is required (minimum 5 characters).' });
    }

    let item = await StudyResource.findById(req.params.id);
    let itemType = 'StudyResource';
    let ownerId = null;

    if (item) {
      item.isDeleted = true;
      item.isActive = false;
      await item.save();
      ownerId = item.uploader;
    } else {
      item = await FYPPost.findById(req.params.id);
      itemType = 'FYPPost';
      if (item) {
        item.isDeleted = true;
        item.isActive = false;
        await item.save();
        ownerId = item.author;
      }
    }

    if (!item) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (ownerId) {
      const notification = new Notification({
        user: ownerId,
        type: 'content_removed',
        title: 'Post Removed ⚠️',
        body: `Your academic post "${item.title}" was removed by moderation. Reason: ${reason.trim()}`
      });
      await notification.save();
    }

    await recordAuditLog({
      adminId: req.user._id,
      action: 'remove_content',
      targetType: itemType,
      targetId: item._id,
      reason: reason.trim()
    });

    res.status(200).json({ message: 'Post removed successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
