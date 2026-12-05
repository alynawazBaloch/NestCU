const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const { emitToRoom, isUserOnline, isUserInRoom } = require('../services/socket.service');
const { sendPush, createAppNotification } = require('../services/push.service');
const { uploadImageBuffer } = require('../services/cloudinary.service');

const chatAttachmentUpload = upload.fields([
  { name: 'attachment', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'photo', maxCount: 1 },
]);

// GET /api/conversations - list all conversations for user
router.get('/', protect, async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      participants: req.user._id
    })
      .populate('participants', 'name email avatarUrl department yearOfStudy')
      .sort({ updatedAt: -1 })
      .lean();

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
      .sort({ createdAt: 1 })
      .lean();

    // Mark incoming undelivered messages as delivered when recipient fetches the thread
    const undeliveredIds = messages
      .filter(
        m =>
          m.sender &&
          (m.sender._id || m.sender).toString() !== req.user._id.toString() &&
          !(m.deliveredTo || []).some(id => id.toString() === req.user._id.toString())
      )
      .map(m => m._id);

    if (undeliveredIds.length > 0) {
      await Message.updateMany(
        { _id: { $in: undeliveredIds } },
        { $addToSet: { deliveredTo: req.user._id } }
      );
      for (const msg of messages) {
        if (undeliveredIds.some(id => id.toString() === msg._id.toString())) {
          msg.deliveredTo = [...(msg.deliveredTo || []), req.user._id];
        }
      }
      emitToRoom(`conversation:${conversation._id}`, 'message:delivered', {
        conversationId: conversation._id.toString(),
        messageIds: undeliveredIds.map(id => id.toString()),
        userId: req.user._id.toString()
      });
    }

    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages - send message (supports JSON attachment URL or multipart/form-data image)
router.post('/:id/messages', protect, chatAttachmentUpload, async (req, res, next) => {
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
    const uploadedFile =
      req.file ||
      req.files?.attachment?.[0] ||
      req.files?.image?.[0] ||
      req.files?.photo?.[0] ||
      null;

    let attachmentUrl = typeof attachment === 'string' && attachment.trim() ? attachment.trim() : null;
    if (uploadedFile && uploadedFile.buffer) {
      try {
        attachmentUrl = await uploadImageBuffer(uploadedFile.buffer, {
          folder: 'nestcu/chat',
          resource_type: 'image'
        });
      } catch (uploadErr) {
        console.error('Chat image upload error:', uploadErr);
        return res.status(502).json({ error: 'Photo upload failed, please try again.' });
      }
    }

    const normalizedText = typeof text === 'string' ? text.trim() : '';
    if (!normalizedText && !attachmentUrl) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (normalizedText.length > 1000) {
      return res.status(400).json({ error: 'Message text cannot exceed 1000 characters.' });
    }
    const snippetText = normalizedText || (attachmentUrl ? 'Sent a photo' : '');

    const otherParticipantId = conversation.participants
      .find(id => id.toString() !== req.user._id.toString())
      ?.toString();

    const recipientOnline = Boolean(otherParticipantId && isUserOnline(otherParticipantId));

    const message = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      text: normalizedText,
      attachment: attachmentUrl || null,
      deliveredTo: recipientOnline ? [otherParticipantId] : [],
      readBy: [req.user._id]
    });

    await message.save();

    // Update conversation lastMessage & unread count
    conversation.lastMessage = {
      text: snippetText,
      sender: req.user._id,
      createdAt: message.createdAt
    };

    // Map unread counts
    if (otherParticipantId) {
      const currentUnread = conversation.unreadCounts.get(otherParticipantId) || 0;
      conversation.unreadCounts.set(otherParticipantId, currentUnread + 1);
    }

    await conversation.save();

    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name email avatarUrl department yearOfStudy');

    // Broadcast message via Socket.io message:new
    emitToRoom(`conversation:${conversation._id}`, 'message:new', populatedMessage);

    if (recipientOnline) {
      emitToRoom(`conversation:${conversation._id}`, 'message:delivered', {
        conversationId: conversation._id.toString(),
        messageIds: [message._id.toString()],
        userId: otherParticipantId
      });
    }

    // Send in-app notification & background push notification if recipient isn't inside this active chat room
    if (otherParticipantId) {
      const previewBody = snippetText.length > 80 ? `${snippetText.slice(0, 77)}...` : snippetText;
      await createAppNotification({
        userId: otherParticipantId,
        type: 'new_message',
        module: 'messages',
        title: `${req.user.name || 'Student'}: 💬 New Message`,
        body: previewBody,
        refId: conversation._id,
        actor: req.user._id,
        data: { conversationId: conversation._id.toString(), type: 'chat', module: 'messages' },
        preferenceKey: 'newMessages',
        skipPush: true
      });

      const recipientInActiveChat = isUserInRoom(`conversation:${conversation._id}`, otherParticipantId);
      if (!recipientInActiveChat) {
        await sendPush(
          [otherParticipantId],
          {
            title: req.user.name || 'New Message',
            body: previewBody,
            data: {
              conversationId: conversation._id.toString(),
              type: 'chat',
              module: 'messages',
              senderName: req.user.name || 'Student'
            },
            channelId: 'messages'
          },
          'newMessages'
        );
      }
    }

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

    if (!conversation.participants.map(id => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    // Reset unread counts for current user
    conversation.unreadCounts.set(req.user._id.toString(), 0);
    await conversation.save();

    const unreadMessages = await Message.find({
      conversation: conversation._id,
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id }
    }).select('_id');

    const unreadIds = unreadMessages.map(m => m._id.toString());

    // Mark messages as delivered & read
    await Message.updateMany(
      { conversation: conversation._id, sender: { $ne: req.user._id } },
      { $addToSet: { deliveredTo: req.user._id, readBy: req.user._id } }
    );

    emitToRoom(`conversation:${conversation._id}`, 'message:read', {
      conversationId: conversation._id.toString(),
      readByUserId: req.user._id.toString(),
      messageIds: unreadIds,
      readAt: new Date()
    });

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
