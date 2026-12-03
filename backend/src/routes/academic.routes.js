const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const FYPPost = require('../models/FYPPost');
const CodingQuestion = require('../models/CodingQuestion');
const StudyResource = require('../models/StudyResource');

// GET /api/academic/stats - stats and recent activity feed
router.get('/stats', protect, async (req, res, next) => {
  try {
    // Run counts and recent feeds in parallel for fast response
    const [fypCount, codingCount, resourceCount, latestFyp, latestCoding, latestResources] = await Promise.all([
      FYPPost.countDocuments({}),
      CodingQuestion.countDocuments({}),
      StudyResource.countDocuments({}),
      FYPPost.find({})
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('author', 'name email avatarUrl department yearOfStudy')
        .lean(),
      CodingQuestion.find({})
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('author', 'name email avatarUrl department yearOfStudy')
        .lean(),
      StudyResource.find({})
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('uploader', 'name email avatarUrl department yearOfStudy')
        .lean()
    ]);

    // Combine and mark type
    const mixedActivity = [
      ...latestFyp.map(item => ({ ...item, activityType: 'fyp' })),
      ...latestCoding.map(item => ({ ...item, activityType: 'coding' })),
      ...latestResources.map(item => ({ ...item, activityType: 'resource' }))
    ];

    // Sort by createdAt descending and keep top 10
    mixedActivity.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const recentActivity = mixedActivity.slice(0, 10);

    res.status(200).json({
      fypCount,
      codingCount,
      resourceCount,
      recentActivity
    });
  } catch (err) {
    next(err);
  }
});

const SystemConfig = require('../models/SystemConfig');

// GET /api/academic/exam-week - exam week banner resources
router.get('/exam-week', protect, async (req, res, next) => {
  try {
    const config = await SystemConfig.findOne({ key: 'examWeekMode' });
    const isExamWeekActive = config ? config.value === true : false;

    if (!isExamWeekActive) {
      return res.status(200).json({ resources: [] });
    }

    const resources = await StudyResource.find({ isPinned: true })
      .populate('uploader', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 });

    res.status(200).json({ resources });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
