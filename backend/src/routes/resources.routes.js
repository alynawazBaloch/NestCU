const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const resourceUpload = require('../middleware/resourceUpload.middleware');
const academicPostRateLimiter = require('../middleware/academicRateLimit.middleware');
const { uploadFileBuffer } = require('../services/cloudinary.service');
const StudyResource = require('../models/StudyResource');
const ResourceComment = require('../models/ResourceComment');
const User = require('../models/User');

// GET /api/resources/saved - get wishlisted study resources for current user (must be before /:id)
router.get('/saved', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedResources',
      populate: { path: 'uploader', select: 'name email avatarUrl department yearOfStudy' }
    });

    const saved = (user?.savedResources || []).filter(Boolean);
    res.status(200).json({ resources: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/resources - list study resources
router.get('/', protect, async (req, res, next) => {
  try {
    const { q, semester, type, sort } = req.query;
    let query = { isActive: true, isDeleted: false };

    if (semester) {
      const semesters = semester.split(',').map(s => parseInt(s.trim())).filter(Number);
      if (semesters.length > 0) {
        query.semester = { $in: semesters };
      }
    }

    if (type) {
      query.type = type;
    }

    if (q) {
      query.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { courseCode: { $regex: q, $options: 'i' } }
      ];
    }

    const resources = await StudyResource.find(query)
      .populate('uploader', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 });

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // Compute ratings and freshness
    let populatedResources = await Promise.all(resources.map(async (resource) => {
      const ratings = await ResourceComment.find({ resource: resource._id });
      const avgRating = ratings.length > 0 
        ? ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length 
        : 0;
      const isNew = new Date(resource.createdAt) > sevenDaysAgo;
      return {
        ...resource.toObject(),
        avgRating,
        ratingCount: ratings.length,
        isNew
      };
    }));

    // Sorting
    if (sort === 'downloads') {
      populatedResources.sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0));
    } else if (sort === 'rating') {
      populatedResources.sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0));
    } else if (sort === 'newest') {
      populatedResources.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    res.status(200).json({ resources: populatedResources });
  } catch (err) {
    next(err);
  }
});

// POST /api/resources - upload study resource (real multipart file upload)
router.post('/', protect, academicPostRateLimiter, resourceUpload.single('file'), async (req, res, next) => {
  try {
    const { title, courseCode, semester, type, description } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: 'File is required.' });
    }

    if (!title || title.trim().length < 5 || title.trim().length > 150) {
      return res.status(400).json({ error: 'Title must be between 5 and 150 characters.' });
    }
    if (!courseCode || !courseCode.trim()) {
      return res.status(400).json({ error: 'Course code is required.' });
    }
    if (!semester) {
      return res.status(400).json({ error: 'Semester is required.' });
    }
    const parsedSemester = parseInt(semester);
    if (isNaN(parsedSemester) || parsedSemester < 1 || parsedSemester > 8) {
      return res.status(400).json({ error: 'Semester must be between 1 and 8.' });
    }
    if (!type) {
      return res.status(400).json({ error: 'Type is required.' });
    }

    // Derive fileType and upload buffer directly to Cloudinary
    const fileExt = req.file.originalname.split('.').pop().toLowerCase();
    const secureUrl = await uploadFileBuffer(req.file.buffer, {
      folder: 'nestcu/resources',
      filename: req.file.originalname,
      resource_type: 'raw'
    });

    const resource = new StudyResource({
      uploader: req.user._id,
      title: title.trim(),
      courseCode: courseCode.trim().toUpperCase(),
      semester: parsedSemester,
      type,
      fileUrl: secureUrl,
      fileType: fileExt,
      description: description ? description.trim() : ''
    });

    await resource.save();

    const populatedResource = await StudyResource.findById(resource._id)
      .populate('uploader', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ resource: populatedResource });
  } catch (err) {
    next(err);
  }
});

// GET /api/resources/:id - get single resource with ratings
router.get('/:id', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findById(req.params.id)
      .populate('uploader', 'name email avatarUrl department yearOfStudy');

    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    const reviews = await ResourceComment.find({ resource: resource._id })
      .populate('reviewer', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 });

    const avgRating = reviews.length > 0 
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length 
      : 0;

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const isNew = new Date(resource.createdAt) > sevenDaysAgo;

    res.status(200).json({
      resource,
      reviews,
      avgRating,
      ratingCount: reviews.length,
      isNew
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/resources/:id - edit resource metadata (owner only)
router.put('/:id', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findById(req.params.id);
    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    if (resource.uploader.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Not authorized to update this resource.' });
    }

    const { title, courseCode, semester, type, description } = req.body;

    if (title !== undefined) {
      if (title.trim().length < 5 || title.trim().length > 150) {
        return res.status(400).json({ error: 'Title must be between 5 and 150 characters.' });
      }
      resource.title = title.trim();
    }

    if (courseCode !== undefined) {
      if (!courseCode.trim()) return res.status(400).json({ error: 'Course code is required.' });
      resource.courseCode = courseCode.trim().toUpperCase();
    }

    if (semester !== undefined) {
      const parsedSemester = parseInt(semester);
      if (isNaN(parsedSemester) || parsedSemester < 1 || parsedSemester > 8) {
        return res.status(400).json({ error: 'Semester must be between 1 and 8.' });
      }
      resource.semester = parsedSemester;
    }

    if (type !== undefined) {
      resource.type = type;
    }

    if (description !== undefined) {
      resource.description = description.trim();
    }

    await resource.save();

    const populatedResource = await StudyResource.findById(resource._id)
      .populate('uploader', 'name email avatarUrl department yearOfStudy');

    res.status(200).json({ resource: populatedResource });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/resources/:id - soft delete resource (owner or admin)
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findById(req.params.id);
    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    const isOwner = resource.uploader.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to delete this resource.' });
    }

    resource.isDeleted = true;
    resource.isActive = false;
    await resource.save();

    res.status(200).json({ message: 'Resource deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/resources/:id/rate - add rating/comment (cannot rate own resource)
router.post('/:id/rate', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findById(req.params.id);
    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    // Prevent rating own resource
    if (resource.uploader.toString() === req.user._id.toString()) {
      return res.status(403).json({ error: 'You cannot rate your own resource.' });
    }

    const { rating, comment } = req.body;
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }

    // Check if user already rated this resource
    const existingComment = await ResourceComment.findOne({ resource: resource._id, reviewer: req.user._id });
    if (existingComment) {
      return res.status(400).json({ error: 'You have already rated this resource.' });
    }

    const resourceComment = new ResourceComment({
      resource: resource._id,
      reviewer: req.user._id,
      rating,
      comment: comment ? comment.trim() : ''
    });

    await resourceComment.save();

    const populatedComment = await ResourceComment.findById(resourceComment._id)
      .populate('reviewer', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ review: populatedComment });
  } catch (err) {
    next(err);
  }
});

// PUT /api/resources/:id/download - increment download count and award reputation
router.put('/:id/download', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findByIdAndUpdate(
      req.params.id,
      { $inc: { downloadCount: 1 } },
      { new: true }
    );

    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    // Award uploader +1 reputation point (capped at 50 points per resource)
    if (resource.downloadCount <= 50) {
      await User.findByIdAndUpdate(resource.uploader, { $inc: { reputationPoints: 1 } });
    }

    res.status(200).json({ downloadCount: resource.downloadCount });
  } catch (err) {
    next(err);
  }
});

// POST /api/resources/:id/save - toggle saved resource bookmark
router.post('/:id/save', protect, async (req, res, next) => {
  try {
    const resource = await StudyResource.findById(req.params.id);
    if (!resource || resource.isDeleted) {
      return res.status(404).json({ error: 'Resource not found.' });
    }

    const user = await User.findById(req.user._id);
    const resourceIdStr = resource._id.toString();
    const isSaved = (user.savedResources || []).some(id => id.toString() === resourceIdStr);

    if (isSaved) {
      user.savedResources = (user.savedResources || []).filter(id => id.toString() !== resourceIdStr);
      await user.save();
      return res.status(200).json({ saved: false, message: 'Resource removed from bookmarks.' });
    } else {
      user.savedResources = user.savedResources || [];
      user.savedResources.push(resource._id);
      await user.save();
      return res.status(200).json({ saved: true, message: 'Resource saved to bookmarks.' });
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;
