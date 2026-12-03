const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const StudyGroup = require('../models/StudyGroup');
const StudyGroupMessage = require('../models/StudyGroupMessage');
const Notification = require('../models/Notification');
const { emitToRoom } = require('../services/socket.service');
const { sendPushNotification, createAppNotification } = require('../services/push.service');

// GET /api/study-groups - list groups with unread counts and filters
router.get('/', protect, async (req, res, next) => {
  try {
    const { member, courseCode, q } = req.query;
    let query = { isActive: true, isDeleted: false };

    if (member === 'me') {
      query.members = req.user._id;
    }

    if (courseCode) {
      query.courseCode = { $regex: new RegExp(`^${courseCode.trim()}$`, 'i') };
    }

    if (q) {
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { subject: { $regex: q, $options: 'i' } },
        { courseCode: { $regex: q, $options: 'i' } }
      ];
    }

    const groups = await StudyGroup.find(query)
      .populate('members', 'name email avatarUrl department yearOfStudy')
      .populate('createdBy', 'name email avatarUrl')
      .sort({ createdAt: -1 });

    const currentUserIdStr = req.user._id.toString();

    // Calculate unread counts for each group the current user belongs to
    const populatedGroups = await Promise.all(groups.map(async (group) => {
      const isMember = group.members.some(m => (m._id || m).toString() === currentUserIdStr);
      let unreadCount = 0;

      if (isMember) {
        const readEntry = (group.readState || []).find(r => r.user.toString() === currentUserIdStr);
        const lastReadAt = readEntry ? readEntry.lastReadAt : group.createdAt;

        unreadCount = await StudyGroupMessage.countDocuments({
          group: group._id,
          sender: { $ne: req.user._id },
          createdAt: { $gt: lastReadAt }
        });
      }

      const isFull = group.members.length >= group.maxMembers;

      return {
        ...group.toObject(),
        unreadCount,
        isFull
      };
    }));

    res.status(200).json({ groups: populatedGroups });
  } catch (err) {
    next(err);
  }
});

// POST /api/study-groups - create study group
router.post('/', protect, async (req, res, next) => {
  try {
    const { name, subject, courseCode, maxMembers, requiresApproval } = req.body;

    if (!name || name.trim().length < 3) {
      return res.status(400).json({ error: 'Group name must be at least 3 characters.' });
    }
    if (!subject || !subject.trim()) {
      return res.status(400).json({ error: 'Subject is required.' });
    }
    if (!courseCode || !courseCode.trim()) {
      return res.status(400).json({ error: 'Course code is required.' });
    }

    const parsedMaxMembers = parseInt(maxMembers) || 10;
    if (parsedMaxMembers < 2 || parsedMaxMembers > 50) {
      return res.status(400).json({ error: 'Max members must be between 2 and 50.' });
    }

    const group = new StudyGroup({
      name: name.trim(),
      subject: subject.trim(),
      courseCode: courseCode.trim().toUpperCase(),
      maxMembers: parsedMaxMembers,
      requiresApproval: Boolean(requiresApproval),
      createdBy: req.user._id,
      members: [req.user._id],
      readState: [{ user: req.user._id, lastReadAt: new Date() }]
    });

    await group.save();

    const populatedGroup = await StudyGroup.findById(group._id)
      .populate('members', 'name email avatarUrl department yearOfStudy')
      .populate('createdBy', 'name email avatarUrl');

    res.status(201).json({ group: populatedGroup });
  } catch (err) {
    next(err);
  }
});

// GET /api/study-groups/:id - details + member list
router.get('/:id', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id)
      .populate('members', 'name email avatarUrl department yearOfStudy')
      .populate('createdBy', 'name email avatarUrl');

    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    const currentUserIdStr = req.user._id.toString();
    const isMember = group.members.some(m => (m._id || m).toString() === currentUserIdStr);
    const isCreator = group.createdBy?._id?.toString() === currentUserIdStr;

    res.status(200).json({
      group,
      isMember,
      isCreator,
      isFull: group.members.length >= group.maxMembers
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/study-groups/:id/join - join study group
router.post('/:id/join', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    const currentUserIdStr = req.user._id.toString();

    // Check if user is already in group
    if (group.members.map(id => id.toString()).includes(currentUserIdStr)) {
      return res.status(400).json({ error: 'You are already a member of this study group.' });
    }

    // Check if group is full
    if (group.members.length >= group.maxMembers) {
      return res.status(400).json({ error: 'This study group is already full.' });
    }

    // Check if requires approval
    if (group.requiresApproval) {
      const existingReq = (group.joinRequests || []).find(r => r.user.toString() === currentUserIdStr && r.status === 'pending');
      if (existingReq) {
        return res.status(400).json({ error: 'You have already requested to join this group.' });
      }

      group.joinRequests.push({ user: req.user._id, status: 'pending' });
      await group.save();

      // Notify creator
      await createAppNotification({
        userId: group.createdBy,
        type: 'study_group_join_request',
        module: 'academic',
        title: 'Study Group Join Request',
        body: `${req.user.name} requested to join ${group.name}`,
        refId: group._id,
        actor: req.user._id,
        preferenceKey: 'academicActivity'
      });

      return res.status(200).json({ message: 'Join request sent to group creator.', pending: true });
    }

    group.members.push(req.user._id);
    group.readState.push({ user: req.user._id, lastReadAt: new Date() });
    await group.save();

    const populatedGroup = await StudyGroup.findById(group._id)
      .populate('members', 'name email avatarUrl department yearOfStudy')
      .populate('createdBy', 'name email avatarUrl');

    res.status(200).json({ group: populatedGroup });
  } catch (err) {
    next(err);
  }
});

// POST /api/study-groups/:id/leave - leave study group (transfers ownership if creator leaves)
router.post('/:id/leave', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    const currentUserIdStr = req.user._id.toString();
    const memberIndex = group.members.findIndex(id => id.toString() === currentUserIdStr);

    if (memberIndex === -1) {
      return res.status(400).json({ error: 'You are not a member of this study group.' });
    }

    // Remove member
    group.members.splice(memberIndex, 1);
    group.readState = (group.readState || []).filter(r => r.user.toString() !== currentUserIdStr);

    // If creator leaves: transfer ownership to oldest remaining member or archive
    if (group.createdBy.toString() === currentUserIdStr) {
      if (group.members.length > 0) {
        group.createdBy = group.members[0];
      } else {
        group.isActive = false;
        group.isDeleted = true;
      }
    }

    await group.save();

    res.status(200).json({ message: 'Left study group successfully.', group });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/study-groups/:id - delete study group (creator or admin only)
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    const isCreator = group.createdBy.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isCreator && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to delete this study group.' });
    }

    group.isDeleted = true;
    group.isActive = false;
    await group.save();

    res.status(200).json({ message: 'Study group deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/study-groups/:id/members/:userId - remove member (creator only)
router.delete('/:id/members/:userId', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    if (group.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the creator can remove members.' });
    }

    const targetUserId = req.params.userId;
    if (targetUserId === req.user._id.toString()) {
      return res.status(400).json({ error: 'Use the leave group endpoint to leave.' });
    }

    const memberIdx = group.members.findIndex(id => id.toString() === targetUserId);
    if (memberIdx === -1) {
      return res.status(404).json({ error: 'Member not found in this group.' });
    }

    group.members.splice(memberIdx, 1);
    group.readState = (group.readState || []).filter(r => r.user.toString() !== targetUserId);
    await group.save();

    res.status(200).json({ message: 'Member removed successfully.', group });
  } catch (err) {
    next(err);
  }
});

// PUT /api/study-groups/:id/read - mark group messages as read
router.put('/:id/read', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    const currentUserIdStr = req.user._id.toString();
    const isMember = group.members.some(id => id.toString() === currentUserIdStr);
    if (!isMember) {
      return res.status(403).json({ error: 'Must be a member of the group.' });
    }

    const entryIdx = (group.readState || []).findIndex(r => r.user.toString() === currentUserIdStr);
    if (entryIdx >= 0) {
      group.readState[entryIdx].lastReadAt = new Date();
    } else {
      group.readState.push({ user: req.user._id, lastReadAt: new Date() });
    }

    await group.save();
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/study-groups/:id/messages - get messages with cursor pagination
router.get('/:id/messages', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    // Must be a member to view messages (403)
    if (!group.members.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You must be a member of this group to view messages.' });
    }

    const limit = Math.min(parseInt(req.query.limit) || 30, 50);
    const { before } = req.query;

    let query = { group: group._id, isActive: true, isDeleted: false };

    if (before) {
      const beforeMsg = await StudyGroupMessage.findById(before);
      if (beforeMsg) {
        query.createdAt = { $lt: beforeMsg.createdAt };
      }
    }

    const messages = await StudyGroupMessage.find(query)
      .populate('sender', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = messages.length > limit;
    const resultMessages = hasMore ? messages.slice(0, limit) : messages;

    res.status(200).json({ messages: resultMessages, hasMore });
  } catch (err) {
    next(err);
  }
});

// POST /api/study-groups/:id/messages - send message with push notification to members
router.post('/:id/messages', protect, async (req, res, next) => {
  try {
    const group = await StudyGroup.findById(req.params.id);
    if (!group || group.isDeleted) {
      return res.status(404).json({ error: 'Study group not found.' });
    }

    // Must be a member to send messages (403)
    if (!group.members.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You must be a member of this group to send messages.' });
    }

    const { text, attachment } = req.body;
    if (!text || text.trim() === '') {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ error: 'Message text cannot exceed 2000 characters.' });
    }

    const message = new StudyGroupMessage({
      group: group._id,
      sender: req.user._id,
      text: text.trim(),
      attachment: attachment || null
    });

    await message.save();

    // Update sender's lastReadAt
    const entryIdx = (group.readState || []).findIndex(r => r.user.toString() === req.user._id.toString());
    if (entryIdx >= 0) {
      group.readState[entryIdx].lastReadAt = new Date();
    } else {
      group.readState.push({ user: req.user._id, lastReadAt: new Date() });
    }
    await group.save();

    const populatedMessage = await StudyGroupMessage.findById(message._id)
      .populate('sender', 'name email avatarUrl department yearOfStudy');

    // Broadcast message via Socket.io studyGroup:message
    emitToRoom(`studyGroup:${group._id}`, 'studyGroup:message', populatedMessage);

    // Send push notification to all group members except sender
    const otherMemberIds = group.members.filter(m => m.toString() !== req.user._id.toString());
    if (otherMemberIds.length > 0) {
      sendPushNotification(otherMemberIds, {
        title: `Study Group: ${group.name}`,
        body: `${req.user.name}: ${text.trim().slice(0, 100)}`,
        data: {
          type: 'study_group_message',
          groupId: group._id,
          screen: 'StudyGroupChat',
          params: { id: group._id, name: group.name }
        }
      }, 'academicActivity');
    }

    res.status(201).json({ message: populatedMessage });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
