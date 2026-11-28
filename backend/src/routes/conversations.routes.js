const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const { emitToRoom } = require('../services/socket.service');
const { sendPushNotification, createAppNotification } = require('../services/push.service');

// GET /api/conversations - list all conversations for user
router.get('/', protect, async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      participants: req.user._id
    })
      .populate('participants', 'name email avatarUrl department yearOfStudy')
      .sort({ updatedAt: -1 });

    res.status(200).json({ conversations });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations - start/retrieve conversation (Idempotent)
router.post('/', protect, async (req, res, next) => {
  try {
    const { recipientId, participantId, context } = req.body;
    const targetUserId = recipientId || participantId;

    if (!targetUserId) {
      return res.status(400).json({ error: 'Recipient / Participant ID is required.' });
    }

    if (targetUserId.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot start a conversation with yourself.' });
    }

    // Check if target user exists
    const targetUser = await User.findById(targetUserId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Recipient student not found.' });
    }

    let query = {
      participants: { $all: [req.user._id, targetUserId], $size: 2 }
    };

    if (context && context.module && context.refId) {
      query['context.module'] = context.module;
      query['context.refId'] = context.refId;
    } else {
      query['context.module'] = null;
    }

    let conversation = await Conversation.findOne(query)
      .populate('participants', 'name email avatarUrl department yearOfStudy');

    if (conversation) {
      return res.status(200).json({ conversation });
    }

    conversation = new Conversation({
      participants: [req.user._id, targetUserId],
      context: context && context.module && context.refId ? {
        module: context.module,
        refId: context.refId
      } : {
        module: null,
        refId: null
      },
      unreadCounts: {
        [req.user._id.toString()]: 0,
        [targetUserId.toString()]: 0
      }
    });

    await conversation.save();

    const populatedConversation = await Conversation.findById(conversation._id)
      .populate('participants', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ conversation: populatedConversation });
  } catch (err) {
    next(err);
  }
});

// GET /api/conversations/:id/messages - get messages
router.get('/:id/messages', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    // Must be a participant
    if (!conversation.participants.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to view this conversation.' });
    }

    const messages = await Message.find({ conversation: conversation._id })
      .populate('sender', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: 1 });

    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages - send message
router.post('/:id/messages', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    // Must be a participant
    if (!conversation.participants.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to send messages in this conversation.' });
    }

    const { text, attachment } = req.body;
    if (!text || text.trim() === '') {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (text.length > 1000) {
      return res.status(400).json({ error: 'Message text cannot exceed 1000 characters.' });
    }

    const message = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      text: text.trim(),
      attachment: attachment || null,
      readBy: [req.user._id]
    });

    await message.save();

    // Update conversation lastMessage & unread count
    conversation.lastMessage = {
      text: text.trim(),
      sender: req.user._id,
      createdAt: message.createdAt
    };

    const otherParticipantId = conversation.participants
      .find(id => id.toString() !== req.user._id.toString())
      .toString();

    // Map unread counts
    const currentUnread = conversation.unreadCounts.get(otherParticipantId) || 0;
    conversation.unreadCounts.set(otherParticipantId, currentUnread + 1);

    await conversation.save();

    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name email avatarUrl department yearOfStudy');

    // Broadcast message via Socket.io message:new
    emitToRoom(`conversation:${conversation._id}`, 'message:new', populatedMessage);

    // Send in-app notification & push notification to recipient
    await createAppNotification({
      userId: otherParticipantId,
      type: 'new_message',
      module: 'messages',
      title: `${req.user.name || 'Student'}: 💬 New Message`,
      body: text.length > 80 ? `${text.slice(0, 77)}...` : text,
      refId: conversation._id,
      actor: req.user._id,
      data: { conversationId: conversation._id, type: 'chat_message', module: 'messages' },
      preferenceKey: 'newMessages'
    });

    res.status(201).json({ message: populatedMessage });
  } catch (err) {
    next(err);
  }
});

// PUT /api/conversations/:id/read - mark read
router.put('/:id/read', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    // Reset unread counts for current user
    conversation.unreadCounts.set(req.user._id.toString(), 0);
    await conversation.save();

    // Optionally mark messages as read
    await Message.updateMany(
      { conversation: conversation._id, sender: { $ne: req.user._id } },
      { $addToSet: { readBy: req.user._id } }
    );

    res.status(200).json({ message: 'Conversation marked as read.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/conversations/:id - soft delete
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    // Must be a participant
    if (!conversation.participants.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to delete this conversation.' });
    }

    conversation.isDeleted = true;
    conversation.isActive = false;
    await conversation.save();

    res.status(200).json({ message: 'Conversation deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
