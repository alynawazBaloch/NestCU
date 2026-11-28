const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const academicPostRateLimiter = require('../middleware/academicRateLimit.middleware');
const FYPPost = require('../models/FYPPost');
const FYPComment = require('../models/FYPComment');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendPushNotification, createAppNotification } = require('../services/push.service');

// GET /api/fyp/saved - get wishlisted FYP posts for current user (must be before /:id)
router.get('/saved', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedFYP',
      populate: [
        { path: 'author', select: 'name email avatarUrl department yearOfStudy' },
        { path: 'members.user', select: 'name email avatarUrl department yearOfStudy' }
      ]
    });

    const saved = (user?.savedFYP || []).filter(Boolean);
    res.status(200).json({ posts: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/fyp - list posts with filters and search
router.get('/', protect, async (req, res, next) => {
  try {
    const { domains, q, sort } = req.query;
    let query = { isActive: true, isDeleted: false };

    if (domains) {
      const domainList = domains.split(',').map(d => d.trim()).filter(Boolean);
      if (domainList.length > 0) {
        query.domains = { $in: domainList };
      }
    }

    if (q) {
      query.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } }
      ];
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'group_open') {
      query.isGroupOpen = true;
    }

    let posts;
    if (sort === 'upvotes') {
      posts = await FYPPost.aggregate([
        { $match: { ...query, isActive: true, isDeleted: false } },
        { $addFields: { upvotesCount: { $size: '$upvotes' } } },
        { $sort: { upvotesCount: -1, createdAt: -1 } }
      ]);
      posts = await FYPPost.populate(posts, [
        { path: 'author', select: 'name email avatarUrl department yearOfStudy' },
        { path: 'members.user', select: 'name email avatarUrl department yearOfStudy' }
      ]);
    } else {
      posts = await FYPPost.find(query)
        .populate('author', 'name email avatarUrl department yearOfStudy')
        .populate('members.user', 'name email avatarUrl department yearOfStudy')
        .sort(sortOption);
    }

    res.status(200).json({ posts });
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp - create post
router.post('/', protect, academicPostRateLimiter, async (req, res, next) => {
  try {
    const {
      title,
      description,
      domains,
      supervisorName,
      isGroupOpen,
      maxGroupMembers,
      isSeniorReference,
      githubLink,
      docLink
    } = req.body;

    if (!title || title.trim().length < 10 || title.trim().length > 100) {
      return res.status(400).json({ error: 'Title must be between 10 and 100 characters.' });
    }
    if (!description || description.trim().length < 50 || description.trim().length > 2000) {
      return res.status(400).json({ error: 'Description must be between 50 and 2000 characters.' });
    }
    if (!domains || !Array.isArray(domains) || domains.length === 0) {
      return res.status(400).json({ error: 'At least one domain is required.' });
    }

    const post = new FYPPost({
      author: req.user._id,
      title: title.trim(),
      description: description.trim(),
      domains,
      supervisorName: supervisorName ? supervisorName.trim() : '',
      isGroupOpen: Boolean(isGroupOpen),
      maxGroupMembers: isGroupOpen ? (parseInt(maxGroupMembers) || 2) : 2,
      isSeniorReference: Boolean(isSeniorReference),
      githubLink: githubLink ? githubLink.trim() : '',
      docLink: docLink ? docLink.trim() : '',
      members: [{ user: req.user._id, status: 'accepted' }] // Author is automatically accepted member
    });

    await post.save();
    
    const populatedPost = await FYPPost.findById(post._id)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .populate('members.user', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ post: populatedPost });
  } catch (err) {
    next(err);
  }
});

// GET /api/fyp/:id - get single post
router.get('/:id', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .populate('members.user', 'name email avatarUrl department yearOfStudy');

    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const comments = await FYPComment.find({ post: post._id })
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: 1 });

    res.status(200).json({ post, comments });
  } catch (err) {
    next(err);
  }
});

// PUT /api/fyp/:id - edit post (never wipes members, upvotes, or downvotes)
router.put('/:id', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Not authorized to edit this post.' });
    }

    const {
      title,
      description,
      domains,
      supervisorName,
      isGroupOpen,
      maxGroupMembers,
      isSeniorReference,
      githubLink,
      docLink
    } = req.body;

    if (title && (title.trim().length < 10 || title.trim().length > 100)) {
      return res.status(400).json({ error: 'Title must be between 10 and 100 characters.' });
    }
    if (description && (description.trim().length < 50 || description.trim().length > 2000)) {
      return res.status(400).json({ error: 'Description must be between 50 and 2000 characters.' });
    }
    if (domains && (!Array.isArray(domains) || domains.length === 0)) {
      return res.status(400).json({ error: 'At least one domain is required.' });
    }

    if (title) post.title = title.trim();
    if (description) post.description = description.trim();
    if (domains) post.domains = domains;
    if (supervisorName !== undefined) post.supervisorName = supervisorName.trim();
    if (isGroupOpen !== undefined) post.isGroupOpen = Boolean(isGroupOpen);
    if (maxGroupMembers !== undefined) post.maxGroupMembers = parseInt(maxGroupMembers) || 2;
    if (isSeniorReference !== undefined) post.isSeniorReference = Boolean(isSeniorReference);
    if (githubLink !== undefined) post.githubLink = githubLink.trim();
    if (docLink !== undefined) post.docLink = docLink.trim();

    // Preserve members, upvotes, and downvotes untouched
    await post.save();

    const populatedPost = await FYPPost.findById(post._id)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .populate('members.user', 'name email avatarUrl department yearOfStudy');

    res.status(200).json({ post: populatedPost });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/fyp/:id - delete post
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized to delete this post.' });
    }

    post.isDeleted = true;
    post.isActive = false;
    await post.save();

    res.status(200).json({ message: 'Post deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp/:id/vote - upvote/downvote post
router.post('/:id/vote', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() === req.user._id.toString()) {
      return res.status(403).json({ error: 'You cannot vote on your own post.' });
    }

    const { type } = req.body;
    if (type !== 'upvote' && type !== 'downvote') {
      return res.status(400).json({ error: 'Invalid vote type.' });
    }

    const userId = req.user._id;

    if (type === 'upvote') {
      post.downvotes = post.downvotes.filter(id => id.toString() !== userId.toString());
      if (post.upvotes.map(id => id.toString()).includes(userId.toString())) {
        post.upvotes = post.upvotes.filter(id => id.toString() !== userId.toString());
      } else {
        post.upvotes.push(userId);
      }
    } else {
      post.upvotes = post.upvotes.filter(id => id.toString() !== userId.toString());
      if (post.downvotes.map(id => id.toString()).includes(userId.toString())) {
        post.downvotes = post.downvotes.filter(id => id.toString() !== userId.toString());
      } else {
        post.downvotes.push(userId);
      }
    }

    await post.save();
    res.status(200).json({ upvotes: post.upvotes, downvotes: post.downvotes });
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp/:id/join - send join request
router.post('/:id/join', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot join your own group' });
    }

    if (!post.isGroupOpen) {
      return res.status(400).json({ error: 'This group is not open for members.' });
    }

    const currentUserIdStr = req.user._id.toString();
    const existingMember = post.members.find(m => m.user.toString() === currentUserIdStr);
    if (existingMember) {
      return res.status(400).json({ error: `You have already sent a request or are a member. Status: ${existingMember.status}` });
    }

    const acceptedCount = post.members.filter(m => m.status === 'accepted').length;
    if (acceptedCount >= post.maxGroupMembers) {
      return res.status(400).json({ error: 'This group has reached its maximum size.' });
    }

    post.members.push({ user: req.user._id, status: 'pending' });
    await post.save();

    // Create Notification + Push for post author
    await createAppNotification({
      userId: post.author,
      type: 'fyp_join_request',
      module: 'academic',
      title: 'New FYP Join Request',
      body: `${req.user.name} requested to join your FYP: ${post.title}`,
      refId: post._id,
      actor: req.user._id,
      data: { type: 'fyp_join_request', postId: post._id },
      preferenceKey: 'academicActivity'
    });

    res.status(200).json({ message: 'Request sent successfully.', members: post.members });
  } catch (err) {
    next(err);
  }
});

// PUT /api/fyp/:id/join/:userId - accept/decline join request
router.put('/:id/join/:userId', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the author can accept or decline requests.' });
    }

    const { status } = req.body;
    if (status !== 'accepted' && status !== 'rejected') {
      return res.status(400).json({ error: 'Status must be accepted or rejected.' });
    }

    const targetUserId = req.params.userId;
    const memberIndex = post.members.findIndex(m => m.user.toString() === targetUserId);

    if (memberIndex === -1) {
      return res.status(404).json({ error: 'Request not found.' });
    }

    if (status === 'accepted') {
      const acceptedCount = post.members.filter(m => m.status === 'accepted').length;
      if (acceptedCount >= post.maxGroupMembers) {
        return res.status(400).json({ error: 'This group is already full.' });
      }

      post.members[memberIndex].status = 'accepted';

      await createAppNotification({
        userId: targetUserId,
        type: 'fyp_join_accepted',
        module: 'academic',
        title: 'FYP Join Request Accepted',
        body: `Your request to join '${post.title}' was accepted!`,
        refId: post._id,
        actor: req.user._id,
        data: { type: 'fyp_join_accepted', postId: post._id },
        preferenceKey: 'academicActivity'
      });
    } else {
      post.members.splice(memberIndex, 1);

      await createAppNotification({
        userId: targetUserId,
        type: 'fyp_join_declined',
        module: 'academic',
        title: 'FYP Join Request Declined',
        body: `Your request to join '${post.title}' was declined.`,
        refId: post._id,
        actor: req.user._id,
        data: { type: 'fyp_join_declined', postId: post._id },
        preferenceKey: 'academicActivity'
      });
    }

    await post.save();

    const populatedPost = await FYPPost.findById(post._id)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .populate('members.user', 'name email avatarUrl department yearOfStudy');

    res.status(200).json({ post: populatedPost });
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp/:id/leave - member leaves FYP group
router.post('/:id/leave', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const currentUserIdStr = req.user._id.toString();

    // Author cannot leave their own FYP project
    if (post.author.toString() === currentUserIdStr) {
      return res.status(400).json({ error: 'Author cannot leave their own FYP post. Use delete post instead.' });
    }

    const memberIndex = post.members.findIndex(m => m.user.toString() === currentUserIdStr);
    if (memberIndex === -1) {
      return res.status(400).json({ error: 'You are not a member of this FYP group.' });
    }

    post.members.splice(memberIndex, 1);
    await post.save();

    res.status(200).json({ message: 'Left FYP group successfully.', members: post.members });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/fyp/:id/members/:userId - author removes accepted/pending member
router.delete('/:id/members/:userId', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the author can remove members.' });
    }

    const targetUserId = req.params.userId;
    if (targetUserId === post.author.toString()) {
      return res.status(400).json({ error: 'Cannot remove the author from their own group.' });
    }

    const memberIndex = post.members.findIndex(m => m.user.toString() === targetUserId);
    if (memberIndex === -1) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    post.members.splice(memberIndex, 1);
    await post.save();

    // Notify removed member
    await createAppNotification({
      userId: targetUserId,
      type: 'fyp_member_removed',
      module: 'academic',
      title: 'Removed from FYP Group',
      body: `You have been removed from the FYP group: ${post.title}`,
      refId: post._id,
      actor: req.user._id,
      data: { type: 'fyp_member_removed', postId: post._id },
      preferenceKey: 'academicActivity'
    });

    res.status(200).json({ message: 'Member removed successfully.', members: post.members });
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp/:id/save - toggle saved FYP bookmark
router.post('/:id/save', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const user = await User.findById(req.user._id);
    const postIdStr = post._id.toString();
    const isSaved = (user.savedFYP || []).some(id => id.toString() === postIdStr);

    if (isSaved) {
      user.savedFYP = (user.savedFYP || []).filter(id => id.toString() !== postIdStr);
      await user.save();
      return res.status(200).json({ saved: false, message: 'FYP post removed from bookmarks.' });
    } else {
      user.savedFYP = user.savedFYP || [];
      user.savedFYP.push(post._id);
      await user.save();
      return res.status(200).json({ saved: true, message: 'FYP post saved to bookmarks.' });
    }
  } catch (err) {
    next(err);
  }
});

// POST /api/fyp/:id/comment - add a comment
router.post('/:id/comment', protect, async (req, res, next) => {
  try {
    const post = await FYPPost.findById(req.params.id);
    if (!post || post.isDeleted) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    const { text } = req.body;
    if (!text || text.trim().length < 5) {
      return res.status(400).json({ error: 'Comment must be at least 5 characters long.' });
    }
    if (text.length > 1000) {
      return res.status(400).json({ error: 'Comment cannot exceed 1000 characters.' });
    }

    const comment = new FYPComment({
      post: post._id,
      author: req.user._id,
      text: text.trim()
    });

    await comment.save();

    // Notify author if someone else commented
    if (post.author.toString() !== req.user._id.toString()) {
      await createAppNotification({
        userId: post.author,
        type: 'fyp_comment',
        module: 'academic',
        title: 'New Comment on FYP Post',
        body: `${req.user.name} commented on: ${post.title}`,
        refId: post._id,
        actor: req.user._id,
        data: { type: 'fyp_comment', postId: post._id },
        preferenceKey: 'academicActivity'
      });
    }

    const populatedComment = await FYPComment.findById(comment._id)
      .populate('author', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ comment: populatedComment });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
