const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth.middleware');
const Notification = require('../models/Notification');
const User = require('../models/User');

// POST /api/notifications/push-token - register Expo push token
router.post('/push-token', protect, async (req, res, next) => {
  try {
    const token = req.body?.token || req.body?.expoPushToken;
    if (!token) {
      await User.findByIdAndUpdate(req.user._id, { $set: { expoPushToken: null } });
      return res.status(200).json({ message: 'Push token cleared successfully' });
    }
    if (typeof token !== 'string') {
      return res.status(400).json({ error: 'Push token must be a string' });
    }
    const trimmed = token.trim();
    if (!/^Expo(nent)?PushToken\[.+\]$/.test(trimmed)) {
      return res.status(400).json({ error: 'Invalid push token format' });
    }
    await User.findByIdAndUpdate(req.user._id, { $set: { expoPushToken: trimmed } });
    res.status(200).json({ message: 'Push token updated successfully', token: trimmed });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/unread-count - get badge count
router.get('/unread-count', protect, async (req, res, next) => {
  try {
    const unreadCount = await Notification.countDocuments({
      user: req.user._id,
      isRead: false,
      isDeleted: false,
      isActive: true
    });

    res.status(200).json({ unreadCount });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications - list notifications with cursor pagination & unread count
router.get('/', protect, async (req, res, next) => {
  try {
    const { before, limit } = req.query;
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);

    const filter = {
      user: req.user._id,
      isDeleted: false,
      isActive: true
    };

    if (before && mongoose.isValidObjectId(before)) {
      filter._id = { $lt: before };
    }

    const items = await Notification.find(filter)
      .sort({ _id: -1 })
      .limit(limitNum + 1)
      .populate('actor', 'name avatarUrl');

    const hasMore = items.length > limitNum;
    const notifications = hasMore ? items.slice(0, limitNum) : items;

    const unreadCount = await Notification.countDocuments({
      user: req.user._id,
      isRead: false,
      isDeleted: false,
      isActive: true
    });

    res.status(200).json({
      notifications,
      hasMore,
      unreadCount
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/notifications/:id/read - mark single notification as read
router.put('/:id/read', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id, isDeleted: false },
      { isRead: true },
      { new: true }
    ).populate('actor', 'name avatarUrl');

    if (!notification) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    res.status(200).json({ notification });
  } catch (err) {
    next(err);
  }
});

// PUT /api/notifications/read-all - mark all notifications as read
router.put('/read-all', protect, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: false, isDeleted: false },
      { isRead: true }
    );

    res.status(200).json({ message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/notifications/:id - delete a single notification
router.delete('/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    const notif = await Notification.findOne({
      _id: req.params.id,
      user: req.user._id,
      isDeleted: false
    });

    if (!notif) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    notif.isDeleted = true;
    await notif.save();

    res.status(200).json({ message: 'Notification deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/notifications - clear all read notifications
router.delete('/', protect, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, isRead: true, isDeleted: false },
      { $set: { isDeleted: true } }
    );

    res.status(200).json({ message: 'All read notifications cleared.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
