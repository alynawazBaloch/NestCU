const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const Conversation = require('../models/Conversation');
const GroupInvite = require('../models/GroupInvite');
const Message = require('../models/Message');
const User = require('../models/User');
const { emitToRoom, emitToUser, isUserOnline, isUserInRoom } = require('../services/socket.service');
const { sendPush, createAppNotification } = require('../services/push.service');
const { uploadImageBuffer, uploadAudioBuffer } = require('../services/cloudinary.service');

const PART_FIELDS = 'name rollNumber email avatarUrl department yearOfStudy';

const chatAttachmentUpload = upload.fields([
  { name: 'attachment', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'photo', maxCount: 1 },
  { name: 'audio', maxCount: 1 },
]);

const groupIconUpload = upload.fields([
  { name: 'groupAvatar', maxCount: 1 },
  { name: 'avatar', maxCount: 1 },
  { name: 'icon', maxCount: 1 },
]);

const extractRollNumber = (u) => {
  if (!u || typeof u !== 'object') return '';
  if (u.rollNumber) return String(u.rollNumber).toUpperCase();
  if (u.email) return String(u.email).split('@')[0].trim().toUpperCase();
  return '';
};

const enrichConversationUsers = (conv) => {
  if (!conv) return conv;
  const plain = typeof conv.toObject === 'function' ? conv.toObject() : { ...conv };
  if (Array.isArray(plain.participants)) {
    plain.participants = plain.participants.map((p) =>
      p && typeof p === 'object' ? { ...p, rollNumber: extractRollNumber(p) } : p
    );
  }
  if (Array.isArray(plain.admins)) {
    plain.admins = plain.admins.map((a) =>
      a && typeof a === 'object' ? { ...a, rollNumber: extractRollNumber(a) } : a
    );
  }
  if (plain.createdBy && typeof plain.createdBy === 'object') {
    plain.createdBy = { ...plain.createdBy, rollNumber: extractRollNumber(plain.createdBy) };
  }
  if (plain.lastMessage?.sender && typeof plain.lastMessage.sender === 'object') {
    plain.lastMessage.sender = {
      ...plain.lastMessage.sender,
      rollNumber: extractRollNumber(plain.lastMessage.sender),
    };
  }
  return plain;
};

const isGroupAdmin = (conversation, userId) => {
  const uid = userId.toString();
  const inAdmins = (conversation.admins || []).some((a) => (a?._id || a).toString() === uid);
  const isCreator =
    conversation.createdBy && (conversation.createdBy?._id || conversation.createdBy).toString() === uid;
  return inAdmins || isCreator;
};

const populateConversation = (id) =>
  Conversation.findById(id)
    .populate('participants', PART_FIELDS)
    .populate('admins', 'name rollNumber email avatarUrl')
    .populate('createdBy', 'name rollNumber email avatarUrl')
    .populate('lastMessage.sender', 'name rollNumber');

const attachPendingInvites = async (convObj) => {
  if (!convObj || !convObj.isGroup) return convObj;
  const invites = await GroupInvite.find({
    conversation: convObj._id,
    status: 'pending',
  })
    .populate('invitedUser', PART_FIELDS)
    .populate('invitedBy', 'name rollNumber email avatarUrl')
    .sort({ createdAt: -1 })
    .lean();

  const pendingInvites = invites
    .filter((inv) => inv.invitedUser)
    .map((inv) => ({
      ...inv,
      invitedUser: {
        ...inv.invitedUser,
        rollNumber: extractRollNumber(inv.invitedUser),
      },
      invitedBy: inv.invitedBy
        ? { ...inv.invitedBy, rollNumber: extractRollNumber(inv.invitedBy) }
        : null,
    }));

  return { ...convObj, pendingInvites };
};

const getEnrichedGroupWithInvites = async (conversationId) => {
  const populated = enrichConversationUsers(await populateConversation(conversationId));
  return attachPendingInvites(populated);
};

const parseMemberIds = (raw) => {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    } else if (trimmed) {
      list = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return [...new Set(list.map((id) => (id?._id || id || '').toString()).filter((id) => mongoose.isValidObjectId(id)))];
};

const emitGroupSystemMessage = async (conversation, actorUser, text) => {
  const sysMsg = new Message({
    conversation: conversation._id,
    sender: actorUser._id,
    type: 'system',
    text,
    deliveredTo: conversation.participants.filter((p) => p.toString() !== actorUser._id.toString()),
    readBy: [actorUser._id],
  });
  await sysMsg.save();

  conversation.lastMessage = {
    text,
    sender: actorUser._id,
    createdAt: sysMsg.createdAt,
  };
  await conversation.save();

  const populatedSys = await Message.findById(sysMsg._id).populate('sender', PART_FIELDS).lean();
  if (populatedSys?.sender) {
    populatedSys.sender.rollNumber = extractRollNumber(populatedSys.sender);
  }
  emitToRoom(`conversation:${conversation._id}`, 'message:new', populatedSys);
  for (const pid of conversation.participants) {
    const pidStr = pid.toString();
    if (!isUserInRoom(`conversation:${conversation._id}`, pidStr)) {
      emitToUser(pidStr, 'message:new', populatedSys);
    }
  }
  return populatedSys;
};

const EDIT_WINDOW_MS = 15 * 60 * 1000;

const enrichMessageDoc = (m) => {
  if (!m || typeof m !== 'object') return m;
  if (m.sender && typeof m.sender === 'object') {
    m.sender.rollNumber = extractRollNumber(m.sender);
  }
  if (m.replyTo && typeof m.replyTo === 'object') {
    if (m.replyTo.sender && typeof m.replyTo.sender === 'object') {
      m.replyTo.sender.rollNumber = extractRollNumber(m.replyTo.sender);
    }
    if (m.replyTo.attachment && !m.replyTo.imageUrl) {
      m.replyTo.imageUrl = m.replyTo.attachment;
    }
  }
  if (Array.isArray(m.reactions)) {
    m.reactions = m.reactions.map((r) => ({
      ...r,
      user:
        r?.user && typeof r.user === 'object'
          ? { ...r.user, rollNumber: extractRollNumber(r.user) }
          : r?.user,
    }));
  }
  if (m.attachment && !m.imageUrl) {
    m.imageUrl = m.attachment;
  }
  return m;
};

const fetchPopulatedMessage = async (messageId) => {
  const doc = await Message.findById(messageId)
    .populate('sender', PART_FIELDS)
    .populate({
      path: 'replyTo',
      select: 'text type attachment audioUrl audioDuration deletedForEveryone sender',
      populate: { path: 'sender', select: 'name rollNumber email avatarUrl' },
    })
    .populate('reactions.user', 'name rollNumber email avatarUrl')
    .lean();
  return enrichMessageDoc(doc);
};

const buildSnippetForConversation = (msg) => {
  if (!msg) return '';
  if (msg.deletedForEveryone) return '🚫 This message was deleted';
  if (msg.type === 'audio' || msg.audioUrl) return '🎤 Voice message';
  if (msg.text && msg.text.trim()) return msg.text.trim();
  if (msg.attachment || msg.imageUrl) return 'Sent a photo';
  return '';
};

const syncConversationLastMessagePreview = async (conversation, modifiedMsg) => {
  const latest = await Message.findOne({ conversation: conversation._id })
    .sort({ createdAt: -1 })
    .select('_id')
    .lean();
  if (!latest || latest._id.toString() !== modifiedMsg._id.toString()) {
    return;
  }
  conversation.lastMessage = {
    text: buildSnippetForConversation(modifiedMsg),
    sender: modifiedMsg.sender,
    createdAt: modifiedMsg.createdAt,
  };
  await conversation.save();
  const updatePayload = {
    conversationId: conversation._id.toString(),
    lastMessage: conversation.lastMessage,
  };
  emitToRoom(`conversation:${conversation._id}`, 'conversation:updated', updatePayload);
  for (const pid of conversation.participants || []) {
    const pidStr = pid.toString();
    if (!isUserInRoom(`conversation:${conversation._id}`, pidStr)) {
      emitToUser(pidStr, 'conversation:updated', updatePayload);
    }
  }
};

const notifyAndBroadcastMessage = async (
  conversation,
  populatedMessage,
  snippetText,
  isAudioMessage,
  actorUser,
  otherParticipantIds,
  onlineParticipantIds
) => {
  emitToRoom(`conversation:${conversation._id}`, 'message:new', populatedMessage);
  for (const pid of otherParticipantIds) {
    if (!isUserInRoom(`conversation:${conversation._id}`, pid)) {
      emitToUser(pid, 'message:new', populatedMessage);
    }
  }

  for (const pid of onlineParticipantIds) {
    emitToRoom(`conversation:${conversation._id}`, 'message:delivered', {
      conversationId: conversation._id.toString(),
      messageIds: [populatedMessage._id.toString()],
      userId: pid,
    });
  }

  const previewBody = snippetText.length > 80 ? `${snippetText.slice(0, 77)}...` : snippetText;
  const pushMessageBody = isAudioMessage ? '🎤 Sent a voice message' : previewBody;
  const senderName = actorUser.name || 'Student';
  const offlineOfRoomIds = otherParticipantIds.filter(
    (pid) => !isUserInRoom(`conversation:${conversation._id}`, pid)
  );

  if (conversation.isGroup) {
    const groupTitle = conversation.groupName || 'Group Message';
    const groupBody = `${senderName}: ${previewBody}`;

    await Promise.all(
      otherParticipantIds.map((pid) =>
        createAppNotification({
          userId: pid,
          type: 'new_message',
          module: 'messages',
          title: groupTitle,
          body: isAudioMessage ? `${senderName}: 🎤 Sent a voice message` : groupBody,
          refId: conversation._id,
          actor: actorUser._id,
          data: { conversationId: conversation._id.toString(), type: 'chat', module: 'messages', isGroup: true },
          preferenceKey: 'newMessages',
          skipPush: true,
        })
      )
    );

    if (offlineOfRoomIds.length > 0) {
      await sendPush(
        offlineOfRoomIds,
        {
          title: groupTitle,
          body: isAudioMessage ? `${senderName}: 🎤 Sent a voice message` : groupBody,
          data: {
            conversationId: conversation._id.toString(),
            type: 'chat',
            module: 'messages',
            isGroup: true,
            senderName,
          },
          channelId: 'messages',
        },
        'newMessages'
      );
    }
  } else if (otherParticipantIds.length > 0) {
    const otherParticipantId = otherParticipantIds[0];
    const isPendingRequest = conversation.requestStatus === 'pending';
    await createAppNotification({
      userId: otherParticipantId,
      type: 'new_message',
      module: 'messages',
      title: isPendingRequest ? `Message Request from ${senderName}` : `${senderName}: 💬 New Message`,
      body: pushMessageBody,
      refId: conversation._id,
      actor: actorUser._id,
      data: { conversationId: conversation._id.toString(), type: 'chat', module: 'messages', isRequest: isPendingRequest },
      preferenceKey: 'newMessages',
      skipPush: true,
    });

    if (offlineOfRoomIds.includes(otherParticipantId)) {
      await sendPush(
        [otherParticipantId],
        {
          title: isPendingRequest ? `Message Request · ${senderName}` : (senderName || 'New Message'),
          body: pushMessageBody,
          data: {
            conversationId: conversation._id.toString(),
            type: 'chat',
            module: 'messages',
            senderName,
            isRequest: isPendingRequest,
          },
          channelId: 'messages',
        },
        'newMessages'
      );
    }
  }
};

// GET /api/conversations - list all direct & group conversations for user
router.get('/', protect, async (req, res, next) => {
  try {
    const meStr = req.user._id.toString();
    const conversations = await Conversation.find({
      participants: req.user._id,
    })
      .populate('participants', PART_FIELDS)
      .populate('admins', 'name rollNumber avatarUrl')
      .populate('createdBy', 'name rollNumber avatarUrl')
      .populate('lastMessage.sender', 'name rollNumber')
      .sort({ updatedAt: -1 })
      .lean();

    const visibleConversations = conversations
      .filter((c) => !(c.requestStatus === 'declined' && (!c.requestedBy || c.requestedBy.toString() !== meStr)))
      .map(enrichConversationUsers);

    const seenDirectByPeer = new Map();
    const dedupedConversations = [];
    for (const c of visibleConversations) {
      if (c.isGroup) {
        dedupedConversations.push(c);
        continue;
      }
      const other = (c.participants || []).find((p) => (p?._id || p)?.toString() !== meStr);
      const otherId = (other?._id || other)?.toString();
      if (!otherId) {
        dedupedConversations.push(c);
        continue;
      }
      const existingIdx = seenDirectByPeer.get(otherId);
      if (existingIdx === undefined) {
        seenDirectByPeer.set(otherId, dedupedConversations.length);
        dedupedConversations.push(c);
      } else if (dedupedConversations[existingIdx].requestStatus !== 'active' && c.requestStatus === 'active') {
        dedupedConversations[existingIdx] = c;
      }
    }

    res.status(200).json({ conversations: dedupedConversations });
  } catch (err) {
    next(err);
  }
});

// GET /api/conversations/group-invites - Pending group invitations for the logged-in user
router.get('/group-invites', protect, async (req, res, next) => {
  try {
    const rawInvites = await GroupInvite.find({
      invitedUser: req.user._id,
      status: 'pending',
    })
      .populate('conversation', 'groupName groupDescription groupAvatar participants admins isGroup isActive isDeleted')
      .populate('invitedBy', 'name rollNumber email avatarUrl')
      .sort({ createdAt: -1 })
      .lean();

    const invites = rawInvites
      .filter((inv) => inv.conversation && inv.conversation.isGroup && inv.conversation.isActive !== false && !inv.conversation.isDeleted)
      .map((inv) => ({
        ...inv,
        invitedBy: inv.invitedBy
          ? { ...inv.invitedBy, rollNumber: extractRollNumber(inv.invitedBy) }
          : null,
      }));

    res.status(200).json({ invites });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/group-invites/:inviteId/accept - Accept a pending group invite
router.post('/group-invites/:inviteId/accept', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.inviteId)) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    const invite = await GroupInvite.findById(req.params.inviteId);
    if (!invite) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    if (invite.invitedUser.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'You are not authorized to accept this invitation.' });
    }
    if (invite.status !== 'pending') {
      return res.status(400).json({ error: 'This invitation is no longer pending.' });
    }

    const conversation = await Conversation.findById(invite.conversation);
    if (!conversation || !conversation.isGroup) {
      return res.status(404).json({ error: 'Group conversation no longer exists.' });
    }

    invite.status = 'accepted';
    await invite.save();

    const meStr = req.user._id.toString();
    if (!conversation.participants.some((p) => p.toString() === meStr)) {
      conversation.participants.push(req.user._id);
    }
    if (conversation.unreadCounts) {
      conversation.unreadCounts.set(meStr, 0);
    }
    await conversation.save();

    await emitGroupSystemMessage(
      conversation,
      req.user,
      `${req.user.name || 'A student'} joined the group`
    );

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToUser(meStr, 'conversation:new', { conversation: updated });
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });
    emitToRoom(`conversation:${conversation._id}`, 'group:invite_accepted', {
      inviteId: invite._id.toString(),
      conversationId: conversation._id.toString(),
      userId: meStr,
      conversation: updated,
    });
    if (invite.invitedBy) {
      emitToUser(invite.invitedBy.toString(), 'group:invite_accepted', {
        inviteId: invite._id.toString(),
        conversationId: conversation._id.toString(),
        userId: meStr,
        conversation: updated,
      });
    }

    res.status(200).json({ conversation: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/group-invites/:inviteId/reject - Reject a pending group invite
router.post('/group-invites/:inviteId/reject', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.inviteId)) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    const invite = await GroupInvite.findById(req.params.inviteId);
    if (!invite) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    if (invite.invitedUser.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'You are not authorized to reject this invitation.' });
    }
    if (invite.status !== 'pending') {
      return res.status(400).json({ error: 'This invitation is no longer pending.' });
    }

    invite.status = 'rejected';
    await invite.save();

    const updated = await getEnrichedGroupWithInvites(invite.conversation);
    if (updated) {
      emitToRoom(`conversation:${invite.conversation}`, 'group:updated', { conversation: updated });
    }
    if (invite.invitedBy) {
      emitToUser(invite.invitedBy.toString(), 'group:invite_rejected', {
        inviteId: invite._id.toString(),
        conversationId: invite.conversation.toString(),
        userId: req.user._id.toString(),
      });
    }

    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/groups - Create Friends-Only Group Chat via Invitations
router.post('/groups', protect, groupIconUpload, async (req, res, next) => {
  try {
    const { groupName, groupDescription, memberIds, groupAvatar, onlyAdminsCanMessage, onlyAdminsCanEditInfo, onlyAdminsCanAddMembers } = req.body;
    const cleanName = typeof groupName === 'string' ? groupName.trim() : '';
    if (!cleanName || cleanName.length > 80) {
      return res.status(400).json({ error: 'Group name is required (max 80 characters).' });
    }

    const meStr = req.user._id.toString();
    const parsedIds = parseMemberIds(memberIds).filter((id) => id !== meStr);
    if (parsedIds.length === 0) {
      return res.status(400).json({ error: 'Please select at least 1 accepted friend to invite.' });
    }

    const currentUserDoc = await User.findById(req.user._id).select('friends name').lean();
    const myFriendSet = new Set((currentUserDoc?.friends || []).map((f) => f.toString()));
    const nonFriendIds = parsedIds.filter((id) => !myFriendSet.has(id));
    if (nonFriendIds.length > 0) {
      return res.status(403).json({ error: 'You can only invite accepted friends to a group' });
    }

    const validMembers = await User.find({
      _id: { $in: parsedIds },
      status: 'active',
    }).select('_id name');

    if (validMembers.length === 0) {
      return res.status(400).json({ error: 'No valid active friends selected.' });
    }

    const uploadedFile =
      req.file ||
      req.files?.groupAvatar?.[0] ||
      req.files?.avatar?.[0] ||
      req.files?.icon?.[0] ||
      null;

    let avatarUrl = typeof groupAvatar === 'string' && /^https?:\/\//i.test(groupAvatar.trim())
      ? groupAvatar.trim()
      : '';

    if (uploadedFile && uploadedFile.buffer) {
      try {
        avatarUrl = await uploadImageBuffer(uploadedFile.buffer, {
          folder: 'nestcu/groups',
          resource_type: 'image',
        });
      } catch (uploadErr) {
        console.error('Group icon upload error:', uploadErr);
        return res.status(502).json({ error: 'Group icon upload failed, please try again.' });
      }
    }

    const toBool = (v, fallback) => {
      if (v === undefined || v === null) return fallback;
      return v === true || v === 'true';
    };

    const conversation = new Conversation({
      isGroup: true,
      groupName: cleanName,
      groupDescription: typeof groupDescription === 'string' ? groupDescription.trim().slice(0, 300) : '',
      groupAvatar: avatarUrl,
      createdBy: req.user._id,
      admins: [req.user._id],
      participants: [req.user._id],
      unreadCounts: { [meStr]: 0 },
      groupSettings: {
        onlyAdminsCanMessage: toBool(onlyAdminsCanMessage, false),
        onlyAdminsCanEditInfo: toBool(onlyAdminsCanEditInfo, true),
        onlyAdminsCanAddMembers: toBool(onlyAdminsCanAddMembers, false),
      },
    });

    await conversation.save();

    const createdInvites = await GroupInvite.insertMany(
      validMembers.map((m) => ({
        conversation: conversation._id,
        invitedBy: req.user._id,
        invitedUser: m._id,
        status: 'pending',
      }))
    );

    const invitedNames = validMembers.map((m) => m.name).join(', ');
    const sysMsg = await emitGroupSystemMessage(
      conversation,
      req.user,
      `${req.user.name || 'Admin'} created group "${cleanName}" and invited ${invitedNames}`
    );

    const populated = await getEnrichedGroupWithInvites(conversation._id);

    const otherMemberIds = validMembers.map((m) => m._id.toString());
    for (const inv of createdInvites) {
      emitToUser(inv.invitedUser.toString(), 'group:invite', {
        inviteId: inv._id.toString(),
        conversationId: conversation._id.toString(),
        groupName: cleanName,
        invitedBy: {
          _id: req.user._id,
          name: req.user.name,
        },
      });
    }

    await sendPush(
      otherMemberIds,
      {
        title: 'Group Invitation',
        body: `${req.user.name || 'A friend'} invited you to join "${cleanName}"`,
        data: {
          conversationId: conversation._id.toString(),
          type: 'group_invite',
          module: 'messages',
          isGroup: true,
        },
        channelId: 'messages',
      },
      'newMessages'
    );

    res.status(201).json({ conversation: populated, systemMessage: sysMsg });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations - start/retrieve 1-on-1 conversation (Idempotent) with Friend/Work vs Message Request rules
router.post('/', protect, async (req, res, next) => {
  try {
    const { recipientId, participantId, context, contextType, contextTitle } = req.body;
    const targetUserId = recipientId || participantId;

    if (!targetUserId) {
      return res.status(400).json({ error: 'Recipient / Participant ID is required.' });
    }

    if (!mongoose.isValidObjectId(targetUserId)) {
      return res.status(400).json({ error: 'Invalid recipient ID.' });
    }

    if (targetUserId.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot start a conversation with yourself.' });
    }

    const [senderUser, targetUser] = await Promise.all([
      User.findById(req.user._id).select('friends blockedUsers'),
      User.findById(targetUserId).select('friends status blockedUsers'),
    ]);
    if (!targetUser) {
      return res.status(404).json({ error: 'Recipient student not found.' });
    }
    const isBlocked =
      senderUser?.blockedUsers?.some((b) => b.toString() === targetUserId.toString()) ||
      targetUser?.blockedUsers?.some((b) => b.toString() === req.user._id.toString());
    if (isBlocked) {
      return res.status(403).json({ error: 'Cannot start a conversation with this user.' });
    }

    const workModules = new Set(['ride', 'hostel', 'book', 'tech']);
    const rawContextType = contextType || context?.module || 'general';
    const resolvedContextType = workModules.has(rawContextType) ? rawContextType : 'general';
    const resolvedContextTitle =
      typeof contextTitle === 'string' && contextTitle.trim()
        ? contextTitle.trim().slice(0, 120)
        : (typeof context?.subject === 'string' ? context.subject.trim().slice(0, 120) : '');
    const isWorkInquiry = workModules.has(resolvedContextType);

    const areFriends =
      Boolean(senderUser?.friends?.some((f) => f.toString() === targetUserId.toString())) ||
      Boolean(targetUser?.friends?.some((f) => f.toString() === req.user._id.toString()));

    const query = {
      isGroup: { $ne: true },
      participants: { $all: [req.user._id, targetUserId], $size: 2 },
    };

    const existingThreads = await Conversation.find(query)
      .sort({ updatedAt: -1 })
      .populate('participants', PART_FIELDS);

    const existingConversation =
      existingThreads.find((t) => t.requestStatus === 'active') || existingThreads[0] || null;

    if (existingConversation) {
      let dirty = false;
      if ((isWorkInquiry || areFriends) && existingConversation.requestStatus !== 'active') {
        existingConversation.requestStatus = 'active';
        existingConversation.requestedBy = null;
        dirty = true;
      } else if (!isWorkInquiry && !areFriends && existingConversation.requestStatus === 'declined') {
        existingConversation.requestStatus = 'pending';
        existingConversation.requestedBy = req.user._id;
        dirty = true;
      }
      if (isWorkInquiry && existingConversation.contextType === 'general') {
        existingConversation.contextType = resolvedContextType;
        if (resolvedContextTitle) existingConversation.contextTitle = resolvedContextTitle;
        dirty = true;
      }
      if (dirty) {
        await existingConversation.save();
      }
      return res.status(200).json({ conversation: enrichConversationUsers(existingConversation) });
    }

    const shouldAutoActivate = isWorkInquiry || areFriends;
    const conversation = new Conversation({
      isGroup: false,
      participants: [req.user._id, targetUserId],
      context: context && context.module && context.refId
        ? { module: context.module, refId: context.refId }
        : { module: null, refId: null },
      contextType: resolvedContextType,
      contextTitle: resolvedContextTitle,
      requestStatus: shouldAutoActivate ? 'active' : 'pending',
      requestedBy: shouldAutoActivate ? null : req.user._id,
      unreadCounts: {
        [req.user._id.toString()]: 0,
        [targetUserId.toString()]: 0,
      },
    });

    await conversation.save();

    const populatedConversation = await Conversation.findById(conversation._id)
      .populate('participants', PART_FIELDS);

    res.status(201).json({ conversation: enrichConversationUsers(populatedConversation) });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/accept-request - Approve an incoming Message Request
router.post('/:id/accept-request', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    const isPart = conversation.participants.some((p) => p.toString() === meStr);
    if (!isPart) {
      return res.status(403).json({ error: 'You are not authorized to accept this request.' });
    }

    if (conversation.requestedBy && conversation.requestedBy.toString() === meStr) {
      return res.status(403).json({ error: 'Only the recipient can accept this message request.' });
    }

    conversation.requestStatus = 'active';
    conversation.requestedBy = null;
    await conversation.save();

    const populated = enrichConversationUsers(await populateConversation(conversation._id));
    for (const p of populated.participants) {
      emitToUser((p._id || p).toString(), 'conversation:request_accepted', {
        conversationId: conversation._id.toString(),
        conversation: populated,
      });
    }
    emitToRoom(`conversation:${conversation._id}`, 'conversation:request_accepted', {
      conversationId: conversation._id.toString(),
      conversation: populated,
    });

    res.status(200).json({ conversation: populated, message: 'Message request accepted.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/decline-request - Decline an incoming Message Request
router.post('/:id/decline-request', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    const isPart = conversation.participants.some((p) => p.toString() === meStr);
    if (!isPart) {
      return res.status(403).json({ error: 'You are not authorized to decline this request.' });
    }
    if (conversation.requestedBy && conversation.requestedBy.toString() === meStr) {
      return res.status(403).json({ error: 'Only the recipient can decline this message request.' });
    }

    conversation.requestStatus = 'declined';
    await conversation.save();

    for (const pid of conversation.participants) {
      emitToUser(pid.toString(), 'conversation:request_declined', {
        conversationId: conversation._id.toString(),
      });
    }

    res.status(200).json({ message: 'Message request declined.', conversationId: conversation._id });
  } catch (err) {
    next(err);
  }
});

// GET /api/conversations/:id - full conversation / group details
router.get('/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const conversation = await populateConversation(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    const isPart = (conversation.participants || []).some(
      (p) => (p?._id || p).toString() === req.user._id.toString()
    );
    if (!isPart) {
      return res.status(403).json({ error: 'You are not authorized to view this conversation.' });
    }
    const result = conversation.isGroup
      ? await getEnrichedGroupWithInvites(conversation._id)
      : enrichConversationUsers(conversation);
    res.status(200).json({ conversation: result });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/conversations/:id/group - Edit group info / settings
router.patch('/:id/group', protect, groupIconUpload, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!conversation.isGroup) {
      return res.status(400).json({ error: 'This is not a group conversation.' });
    }
    const meStr = req.user._id.toString();
    const isPart = conversation.participants.some((p) => p.toString() === meStr);
    if (!isPart) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const admin = isGroupAdmin(conversation, req.user._id);
    const {
      groupName,
      groupDescription,
      groupAvatar,
      onlyAdminsCanMessage,
      onlyAdminsCanEditInfo,
      onlyAdminsCanAddMembers,
      groupSettings,
    } = req.body;

    const incomingSettings =
      typeof groupSettings === 'string'
        ? (() => { try { return JSON.parse(groupSettings); } catch { return {}; } })()
        : (groupSettings && typeof groupSettings === 'object' ? groupSettings : {});

    const nextOnlyAdminsMsg =
      onlyAdminsCanMessage !== undefined ? onlyAdminsCanMessage : incomingSettings.onlyAdminsCanMessage;
    const nextOnlyAdminsEdit =
      onlyAdminsCanEditInfo !== undefined ? onlyAdminsCanEditInfo : incomingSettings.onlyAdminsCanEditInfo;
    const nextOnlyAdminsAdd =
      onlyAdminsCanAddMembers !== undefined ? onlyAdminsCanAddMembers : incomingSettings.onlyAdminsCanAddMembers;

    const wantsSettingsChange =
      nextOnlyAdminsMsg !== undefined ||
      nextOnlyAdminsEdit !== undefined ||
      nextOnlyAdminsAdd !== undefined;

    if (wantsSettingsChange && !admin) {
      return res.status(403).json({ error: 'Only group admins can change group settings.' });
    }

    const uploadedFile =
      req.file ||
      req.files?.groupAvatar?.[0] ||
      req.files?.avatar?.[0] ||
      req.files?.icon?.[0] ||
      null;

    const wantsInfoChange =
      groupName !== undefined ||
      groupDescription !== undefined ||
      groupAvatar !== undefined ||
      Boolean(uploadedFile);

    if (wantsInfoChange && conversation.groupSettings?.onlyAdminsCanEditInfo !== false && !admin) {
      return res.status(403).json({ error: 'Only group admins can edit group info.' });
    }

    const changes = [];
    if (groupName !== undefined) {
      const trimmed = typeof groupName === 'string' ? groupName.trim() : '';
      if (!trimmed || trimmed.length > 80) {
        return res.status(400).json({ error: 'Group name must be between 1 and 80 characters.' });
      }
      if (trimmed !== conversation.groupName) {
        conversation.groupName = trimmed;
        changes.push(`changed the group name to "${trimmed}"`);
      }
    }

    if (groupDescription !== undefined) {
      const trimmedDesc = typeof groupDescription === 'string' ? groupDescription.trim().slice(0, 300) : '';
      if (trimmedDesc !== conversation.groupDescription) {
        conversation.groupDescription = trimmedDesc;
        changes.push('updated the group description');
      }
    }

    if (uploadedFile && uploadedFile.buffer) {
      try {
        conversation.groupAvatar = await uploadImageBuffer(uploadedFile.buffer, {
          folder: 'nestcu/groups',
          resource_type: 'image',
        });
        changes.push('updated the group icon');
      } catch (uploadErr) {
        return res.status(502).json({ error: 'Group icon upload failed, please try again.' });
      }
    } else if (typeof groupAvatar === 'string') {
      conversation.groupAvatar = groupAvatar.trim();
      changes.push('updated the group icon');
    }

    const toBool = (v) => v === true || v === 'true';
    if (!conversation.groupSettings) conversation.groupSettings = {};
    if (nextOnlyAdminsMsg !== undefined) {
      const val = toBool(nextOnlyAdminsMsg);
      conversation.groupSettings.onlyAdminsCanMessage = val;
      changes.push(
        val
          ? 'changed settings so only admins can send messages'
          : 'changed settings so all participants can send messages'
      );
    }
    if (nextOnlyAdminsEdit !== undefined) {
      conversation.groupSettings.onlyAdminsCanEditInfo = toBool(nextOnlyAdminsEdit);
      if (changes.length === 0) changes.push('updated group info permissions');
    }
    if (nextOnlyAdminsAdd !== undefined) {
      conversation.groupSettings.onlyAdminsCanAddMembers = toBool(nextOnlyAdminsAdd);
      if (changes.length === 0) changes.push('updated add-member permissions');
    }

    await conversation.save();

    if (changes.length > 0) {
      await emitGroupSystemMessage(conversation, req.user, `${req.user.name || 'Admin'} ${changes[0]}`);
    }

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });

    res.status(200).json({ conversation: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/members - Invite accepted friends to an existing group
router.post('/:id/members', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!conversation.isGroup) {
      return res.status(400).json({ error: 'Cannot invite members to a direct chat.' });
    }
    const meStr = req.user._id.toString();
    const isPart = conversation.participants.some((p) => p.toString() === meStr);
    if (!isPart) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }
    if (conversation.groupSettings?.onlyAdminsCanAddMembers && !isGroupAdmin(conversation, req.user._id)) {
      return res.status(403).json({ error: 'Only group admins can invite members.' });
    }

    const rawIds = req.body.memberIds || (req.body.memberId ? [req.body.memberId] : []);
    const existingSet = new Set(conversation.participants.map((p) => p.toString()));
    const incomingIds = parseMemberIds(rawIds).filter((id) => !existingSet.has(id));

    if (incomingIds.length === 0) {
      return res.status(400).json({ error: 'No new valid members provided.' });
    }

    const currentUserDoc = await User.findById(req.user._id).select('friends name').lean();
    const myFriendSet = new Set((currentUserDoc?.friends || []).map((f) => f.toString()));
    const nonFriendIds = incomingIds.filter((id) => !myFriendSet.has(id));
    if (nonFriendIds.length > 0) {
      return res.status(403).json({ error: 'You can only invite accepted friends to a group' });
    }

    const usersToInvite = await User.find({ _id: { $in: incomingIds }, status: 'active' }).select('_id name');
    if (usersToInvite.length === 0) {
      return res.status(400).json({ error: 'No active friends found to invite.' });
    }

    const existingInvites = await GroupInvite.find({
      conversation: conversation._id,
      invitedUser: { $in: usersToInvite.map((u) => u._id) },
    });
    const inviteByUser = new Map(existingInvites.map((inv) => [inv.invitedUser.toString(), inv]));

    const newlyInvitedUsers = [];
    const newlyCreatedInvites = [];
    for (const u of usersToInvite) {
      const uid = u._id.toString();
      const prevInv = inviteByUser.get(uid);
      if (prevInv) {
        if (prevInv.status === 'pending') continue;
        prevInv.status = 'pending';
        prevInv.invitedBy = req.user._id;
        await prevInv.save();
        newlyInvitedUsers.push(u);
        newlyCreatedInvites.push(prevInv);
      } else {
        const created = await GroupInvite.create({
          conversation: conversation._id,
          invitedBy: req.user._id,
          invitedUser: u._id,
          status: 'pending',
        });
        newlyInvitedUsers.push(u);
        newlyCreatedInvites.push(created);
      }
    }

    if (newlyInvitedUsers.length === 0) {
      return res.status(400).json({ error: 'Selected friend(s) already have pending invitations.' });
    }

    const invitedNames = newlyInvitedUsers.map((u) => u.name).join(', ');
    await emitGroupSystemMessage(conversation, req.user, `${req.user.name || 'A member'} invited ${invitedNames}`);

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });

    const newIds = newlyInvitedUsers.map((u) => u._id.toString());
    for (const inv of newlyCreatedInvites) {
      emitToUser(inv.invitedUser.toString(), 'group:invite', {
        inviteId: inv._id.toString(),
        conversationId: conversation._id.toString(),
        groupName: conversation.groupName || 'Group Chat',
        invitedBy: {
          _id: req.user._id,
          name: req.user.name,
        },
      });
    }

    await sendPush(
      newIds,
      {
        title: 'Group Invitation',
        body: `${req.user.name || 'A friend'} invited you to join "${conversation.groupName || 'a group'}"`,
        data: { conversationId: conversation._id.toString(), type: 'group_invite', module: 'messages', isGroup: true },
        channelId: 'messages',
      },
      'newMessages'
    );

    res.status(200).json({ conversation: updated, invitedCount: newlyInvitedUsers.length });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/conversations/:id/group-invites/:inviteId - Cancel a pending group invite (Admin or inviter)
router.delete('/:id/group-invites/:inviteId', protect, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.inviteId)) {
      return res.status(404).json({ error: 'Group invitation not found.' });
    }
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation || !conversation.isGroup) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    const invite = await GroupInvite.findOne({
      _id: req.params.inviteId,
      conversation: conversation._id,
      status: 'pending',
    });
    if (!invite) {
      return res.status(404).json({ error: 'Pending invitation not found.' });
    }

    const meStr = req.user._id.toString();
    const canCancel = isGroupAdmin(conversation, req.user._id) || invite.invitedBy?.toString() === meStr;
    if (!canCancel) {
      return res.status(403).json({ error: 'Only group admins can cancel pending invitations.' });
    }

    await GroupInvite.deleteOne({ _id: invite._id });

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });
    emitToUser(invite.invitedUser.toString(), 'group:invite_cancelled', {
      inviteId: invite._id.toString(),
      conversationId: conversation._id.toString(),
    });

    res.status(200).json({ success: true, conversation: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/conversations/:id/members/:memberId - Remove member or leave group
router.delete('/:id/members/:memberId', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!conversation.isGroup) {
      return res.status(400).json({ error: 'Cannot remove members from a direct chat.' });
    }

    const meStr = req.user._id.toString();
    const targetId = req.params.memberId;
    if (!mongoose.isValidObjectId(targetId)) {
      return res.status(400).json({ error: 'Invalid member ID.' });
    }

    const isPart = conversation.participants.some((p) => p.toString() === meStr);
    if (!isPart) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const targetIsPart = conversation.participants.some((p) => p.toString() === targetId);
    if (!targetIsPart) {
      return res.status(404).json({ error: 'Member not found in this group.' });
    }

    const isSelfLeaving = targetId === meStr;
    if (!isSelfLeaving && !isGroupAdmin(conversation, req.user._id)) {
      return res.status(403).json({ error: 'Only group admins can remove members.' });
    }

    if (!isSelfLeaving && conversation.createdBy && conversation.createdBy.toString() === targetId) {
      return res.status(403).json({ error: 'Cannot remove the group creator.' });
    }

    const targetUser = await User.findById(targetId).select('name').lean();

    conversation.participants = conversation.participants.filter((p) => p.toString() !== targetId);
    conversation.admins = (conversation.admins || []).filter((a) => a.toString() !== targetId);

    if (conversation.participants.length === 0) {
      conversation.isDeleted = true;
      conversation.isActive = false;
      await conversation.save();
      await GroupInvite.deleteMany({ conversation: conversation._id });
      emitToUser(targetId, 'group:deleted', { conversationId: conversation._id.toString() });
      return res.status(200).json({ message: 'You left the group and the empty group was deleted.', deleted: true });
    }

    // If last admin left, auto-promote the oldest remaining member
    if (conversation.admins.length === 0) {
      conversation.admins.push(conversation.participants[0]);
    }

    await conversation.save();

    const sysText = isSelfLeaving
      ? `${req.user.name || 'A member'} left the group`
      : `${req.user.name || 'Admin'} removed ${targetUser?.name || 'a member'}`;
    await emitGroupSystemMessage(conversation, req.user, sysText);

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });
    emitToUser(targetId, 'group:removed', { conversationId: conversation._id.toString() });

    res.status(200).json({ conversation: updated, message: sysText });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/admins/:memberId - Promote member to Admin
router.post('/:id/admins/:memberId', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation || !conversation.isGroup) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    if (!isGroupAdmin(conversation, req.user._id)) {
      return res.status(403).json({ error: 'Only group admins can promote members.' });
    }

    const targetId = req.params.memberId;
    if (!mongoose.isValidObjectId(targetId) || !conversation.participants.some((p) => p.toString() === targetId)) {
      return res.status(404).json({ error: 'Member not found in this group.' });
    }

    const alreadyAdmin = (conversation.admins || []).some((a) => a.toString() === targetId);
    if (!alreadyAdmin) {
      conversation.admins.push(targetId);
      await conversation.save();
      const targetUser = await User.findById(targetId).select('name').lean();
      await emitGroupSystemMessage(
        conversation,
        req.user,
        `${req.user.name || 'Admin'} made ${targetUser?.name || 'a member'} an admin`
      );
    }

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });
    res.status(200).json({ conversation: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/conversations/:id/admins/:memberId - Dismiss Admin
router.delete('/:id/admins/:memberId', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation || !conversation.isGroup) {
      return res.status(404).json({ error: 'Group not found.' });
    }
    if (!isGroupAdmin(conversation, req.user._id)) {
      return res.status(403).json({ error: 'Only group admins can dismiss admins.' });
    }

    const targetId = req.params.memberId;
    if (conversation.createdBy && conversation.createdBy.toString() === targetId) {
      return res.status(403).json({ error: 'Cannot dismiss the group creator as admin.' });
    }

    const targetUser = await User.findById(targetId).select('name').lean();
    conversation.admins = (conversation.admins || []).filter((a) => a.toString() !== targetId);
    if (conversation.admins.length === 0 && conversation.createdBy) {
      conversation.admins.push(conversation.createdBy);
    }
    await conversation.save();

    await emitGroupSystemMessage(
      conversation,
      req.user,
      `${req.user.name || 'Admin'} dismissed ${targetUser?.name || 'a member'} as admin`
    );

    const updated = await getEnrichedGroupWithInvites(conversation._id);
    emitToRoom(`conversation:${conversation._id}`, 'group:updated', { conversation: updated });
    res.status(200).json({ conversation: updated });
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

    if (!conversation.participants.map((id) => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to view this conversation.' });
    }

    const messages = await Message.find({
      conversation: conversation._id,
      deletedFor: { $ne: req.user._id },
    })
      .populate('sender', PART_FIELDS)
      .populate({
        path: 'replyTo',
        select: 'text type attachment audioUrl audioDuration deletedForEveryone sender',
        populate: { path: 'sender', select: 'name rollNumber email avatarUrl' },
      })
      .populate('reactions.user', 'name rollNumber email avatarUrl')
      .sort({ createdAt: 1 })
      .lean();

    for (const m of messages) {
      enrichMessageDoc(m);
    }

    // Mark incoming undelivered messages as delivered when recipient fetches the thread
    const undeliveredIds = messages
      .filter(
        (m) =>
          m.sender &&
          (m.sender._id || m.sender).toString() !== req.user._id.toString() &&
          !(m.deliveredTo || []).some((id) => id.toString() === req.user._id.toString())
      )
      .map((m) => m._id);

    if (undeliveredIds.length > 0) {
      const deliveredAt = new Date();
      await Message.updateMany(
        { _id: { $in: undeliveredIds } },
        { $addToSet: { deliveredTo: req.user._id } }
      );
      await Message.updateMany(
        { _id: { $in: undeliveredIds }, 'deliveryReceipts.user': { $ne: req.user._id } },
        { $push: { deliveryReceipts: { user: req.user._id, deliveredAt } } }
      );
      for (const msg of messages) {
        if (undeliveredIds.some((id) => id.toString() === msg._id.toString())) {
          msg.deliveredTo = [...(msg.deliveredTo || []), req.user._id];
        }
      }
      emitToRoom(`conversation:${conversation._id}`, 'message:delivered', {
        conversationId: conversation._id.toString(),
        messageIds: undeliveredIds.map((id) => id.toString()),
        userId: req.user._id.toString(),
        deliveredAt,
      });
    }

    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages - send message (1-on-1 or Group)
router.post('/:id/messages', protect, chatAttachmentUpload, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((id) => id.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to send messages in this conversation.' });
    }

    if (conversation.isGroup && conversation.groupSettings?.onlyAdminsCanMessage && !isGroupAdmin(conversation, req.user._id)) {
      return res.status(403).json({ error: 'Only group admins can send messages in this group.' });
    }

    // For 1-on-1 Message Requests: enforce block privacy, block declined threads, auto-activate if recipient replies
    if (!conversation.isGroup) {
      const otherPeerId = conversation.participants.map((id) => id.toString()).find((id) => id !== meStr);
      if (otherPeerId) {
        const [senderDoc, peerDoc] = await Promise.all([
          User.findById(req.user._id).select('blockedUsers').lean(),
          User.findById(otherPeerId).select('blockedUsers').lean(),
        ]);
        const isBlocked =
          senderDoc?.blockedUsers?.some((b) => b.toString() === otherPeerId) ||
          peerDoc?.blockedUsers?.some((b) => b.toString() === meStr);
        if (isBlocked) {
          return res.status(403).json({ error: 'Cannot send message to this user.' });
        }
      }
      if (conversation.requestStatus === 'declined') {
        return res.status(403).json({ error: 'This message request was declined.' });
      }
      if (conversation.requestStatus === 'pending' && conversation.requestedBy && conversation.requestedBy.toString() !== meStr) {
        conversation.requestStatus = 'active';
        conversation.requestedBy = null;
      }
    }

    const { text, attachment, audioDuration, waveform, replyTo } = req.body;
    const uploadedAudioFile = req.files?.audio?.[0] || null;
    const uploadedImageFile =
      req.file ||
      req.files?.attachment?.[0] ||
      req.files?.image?.[0] ||
      req.files?.photo?.[0] ||
      null;

    let audioUrl = '';
    if (uploadedAudioFile && uploadedAudioFile.buffer) {
      try {
        audioUrl = await uploadAudioBuffer(uploadedAudioFile.buffer, {
          folder: 'nestcu/voice-notes',
          resource_type: 'video',
          filename: uploadedAudioFile.originalname || 'voice-note.m4a',
        });
      } catch (uploadErr) {
        console.error('Chat voice note upload error:', uploadErr);
        return res.status(502).json({ error: 'Voice note upload failed, please try again.' });
      }
    }

    let parsedWaveform = [];
    if (audioUrl) {
      let rawBars = waveform;
      if (typeof rawBars === 'string') {
        try {
          rawBars = JSON.parse(rawBars);
        } catch {
          rawBars = [];
        }
      }
      if (Array.isArray(rawBars)) {
        parsedWaveform = rawBars
          .slice(0, 48)
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n))
          .map((n) => Math.max(0.15, Math.min(1, Number(n.toFixed(3)))));
      }
    }

    const numericDuration = Number(audioDuration);
    const sanitizedAudioDuration =
      audioUrl && Number.isFinite(numericDuration) && numericDuration >= 0
        ? Math.min(1800, Math.round(numericDuration))
        : 0;

    let attachmentUrl = typeof attachment === 'string' && attachment.trim() ? attachment.trim() : null;
    if (!audioUrl && uploadedImageFile && uploadedImageFile.buffer) {
      try {
        attachmentUrl = await uploadImageBuffer(uploadedImageFile.buffer, {
          folder: 'nestcu/chat',
          resource_type: 'image',
        });
      } catch (uploadErr) {
        console.error('Chat image upload error:', uploadErr);
        return res.status(502).json({ error: 'Photo upload failed, please try again.' });
      }
    }

    const isAudioMessage = Boolean(audioUrl);
    const normalizedText = isAudioMessage ? '' : (typeof text === 'string' ? text.trim() : '');
    if (!isAudioMessage && !normalizedText && !attachmentUrl) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (normalizedText.length > 1000) {
      return res.status(400).json({ error: 'Message text cannot exceed 1000 characters.' });
    }
    const snippetText = isAudioMessage
      ? '🎤 Voice message'
      : (normalizedText || (attachmentUrl ? 'Sent a photo' : ''));

    let replyToId = null;
    if (replyTo && mongoose.isValidObjectId(replyTo)) {
      const replyTarget = await Message.findOne({
        _id: replyTo,
        conversation: conversation._id,
        deletedFor: { $ne: req.user._id },
      })
        .select('_id')
        .lean();
      if (replyTarget) {
        replyToId = replyTarget._id;
      }
    }

    const otherParticipantIds = conversation.participants
      .map((id) => id.toString())
      .filter((id) => id !== meStr);

    const onlineParticipantIds = otherParticipantIds.filter((pid) => isUserOnline(pid));

    const message = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      type: isAudioMessage ? 'audio' : (!normalizedText && attachmentUrl ? 'image' : 'text'),
      text: normalizedText,
      attachment: isAudioMessage ? null : (attachmentUrl || null),
      audioUrl: isAudioMessage ? audioUrl : '',
      audioDuration: sanitizedAudioDuration,
      waveform: parsedWaveform,
      replyTo: replyToId,
      deliveredTo: onlineParticipantIds,
      deliveryReceipts: onlineParticipantIds.map((pid) => ({ user: pid, deliveredAt: new Date() })),
      readBy: [req.user._id],
    });

    await message.save();

    conversation.lastMessage = {
      text: snippetText,
      sender: req.user._id,
      createdAt: message.createdAt,
    };

    for (const pid of otherParticipantIds) {
      const currentUnread = conversation.unreadCounts.get(pid) || 0;
      conversation.unreadCounts.set(pid, currentUnread + 1);
    }

    await conversation.save();

    const populatedMessage = await fetchPopulatedMessage(message._id);

    await notifyAndBroadcastMessage(
      conversation,
      populatedMessage,
      snippetText,
      isAudioMessage,
      req.user,
      otherParticipantIds,
      onlineParticipantIds
    );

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

    if (!conversation.participants.map((id) => id.toString()).includes(req.user._id.toString())) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    conversation.unreadCounts.set(req.user._id.toString(), 0);
    await conversation.save();

    const unreadMessages = await Message.find({
      conversation: conversation._id,
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id },
    }).select('_id');

    const unreadIds = unreadMessages.map((m) => m._id.toString());
    const readAt = new Date();

    await Message.updateMany(
      { conversation: conversation._id, sender: { $ne: req.user._id } },
      { $addToSet: { deliveredTo: req.user._id, readBy: req.user._id } }
    );

    if (unreadMessages.length > 0) {
      await Message.updateMany(
        {
          _id: { $in: unreadMessages.map((m) => m._id) },
          'readReceipts.user': { $ne: req.user._id },
        },
        {
          $push: { readReceipts: { user: req.user._id, readAt } },
        }
      );
    }

    const receiptPayload = {
      conversationId: conversation._id.toString(),
      userId: req.user._id.toString(),
      readByUserId: req.user._id.toString(),
      messageIds: unreadIds,
      readAt,
    };
    emitToRoom(`conversation:${conversation._id}`, 'message:read', receiptPayload);
    emitToRoom(`conversation:${conversation._id}`, 'message:read_receipt', receiptPayload);

    res.status(200).json({ message: 'Conversation marked as read.' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/conversations/:id/messages/:messageId - edit own text message (15-min window)
router.patch('/:id/messages/:messageId', protect, async (req, res, next) => {
  try {
    const { id: convId, messageId } = req.params;
    if (!mongoose.isValidObjectId(convId) || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ error: 'Invalid conversation or message ID.' });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((p) => p.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    const message = await Message.findOne({ _id: messageId, conversation: conversation._id });
    if (!message) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    if (message.sender.toString() !== meStr) {
      return res.status(403).json({ error: 'You can only edit your own messages.' });
    }
    if (message.deletedForEveryone) {
      return res.status(400).json({ error: 'Deleted messages cannot be edited.' });
    }
    if (message.type !== 'text' || message.attachment || message.audioUrl) {
      return res.status(400).json({ error: 'Only text messages can be edited.' });
    }
    if (Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
      return res.status(403).json({ error: 'Messages can only be edited within 15 minutes of sending.' });
    }

    const newText = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!newText) {
      return res.status(400).json({ error: 'Edited message text cannot be empty.' });
    }
    if (newText.length > 1000) {
      return res.status(400).json({ error: 'Message text cannot exceed 1000 characters.' });
    }

    message.text = newText;
    message.edited = true;
    message.editedAt = new Date();
    await message.save();

    await syncConversationLastMessagePreview(conversation, message);

    const populated = await fetchPopulatedMessage(message._id);
    const payload = {
      conversationId: conversation._id.toString(),
      messageId: message._id.toString(),
      text: message.text,
      edited: true,
      editedAt: message.editedAt,
      message: populated,
    };
    emitToRoom(`conversation:${conversation._id}`, 'message:edited', payload);
    for (const pid of conversation.participants) {
      const pidStr = pid.toString();
      if (!isUserInRoom(`conversation:${conversation._id}`, pidStr)) {
        emitToUser(pidStr, 'message:edited', payload);
      }
    }

    res.status(200).json({ success: true, message: populated });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages/:messageId/delete - delete for me or everyone
router.post('/:id/messages/:messageId/delete', protect, async (req, res, next) => {
  try {
    const { id: convId, messageId } = req.params;
    const { mode } = req.body || {};
    if (!mongoose.isValidObjectId(convId) || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ error: 'Invalid conversation or message ID.' });
    }
    if (mode !== 'me' && mode !== 'everyone') {
      return res.status(400).json({ error: 'Invalid delete mode. Expected "me" or "everyone".' });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((p) => p.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    const message = await Message.findOne({ _id: messageId, conversation: conversation._id });
    if (!message) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    if (mode === 'me') {
      await Message.updateOne(
        { _id: message._id },
        { $addToSet: { deletedFor: req.user._id } }
      );
      return res.status(200).json({
        success: true,
        mode: 'me',
        deletedMode: 'me',
        messageId: message._id.toString(),
      });
    }

    if (message.sender.toString() !== meStr) {
      return res.status(403).json({ error: 'You can only delete your own messages for everyone.' });
    }

    message.deletedForEveryone = true;
    message.deletedAt = new Date();
    message.type = 'text';
    message.text = '';
    message.attachment = null;
    message.audioUrl = '';
    message.audioDuration = 0;
    message.waveform = [];
    message.reactions = [];
    await message.save();

    await syncConversationLastMessagePreview(conversation, message);

    const payload = {
      conversationId: conversation._id.toString(),
      messageId: message._id.toString(),
      deletedAt: message.deletedAt,
      deletedForEveryone: true,
    };
    emitToRoom(`conversation:${conversation._id}`, 'message:deleted_everyone', payload);
    for (const pid of conversation.participants) {
      const pidStr = pid.toString();
      if (!isUserInRoom(`conversation:${conversation._id}`, pidStr)) {
        emitToUser(pidStr, 'message:deleted_everyone', payload);
      }
    }

    res.status(200).json({ success: true, mode: 'everyone', deletedMode: 'everyone', ...payload });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages/:messageId/forward - forward to chats, groups, or friends
router.post('/:id/messages/:messageId/forward', protect, async (req, res, next) => {
  try {
    const { id: convId, messageId } = req.params;
    if (!mongoose.isValidObjectId(convId) || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ error: 'Invalid conversation or message ID.' });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((p) => p.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    const sourceMessage = await Message.findOne({
      _id: messageId,
      conversation: conversation._id,
      deletedFor: { $ne: req.user._id },
    }).lean();

    if (!sourceMessage) {
      return res.status(404).json({ error: 'Source message not found.' });
    }
    if (sourceMessage.deletedForEveryone || sourceMessage.type === 'system') {
      return res.status(400).json({ error: 'This message cannot be forwarded.' });
    }

    const rawConvIds = Array.isArray(req.body?.targetConversationIds) ? req.body.targetConversationIds : [];
    const rawFriendIds = Array.isArray(req.body?.targetFriendIds) ? req.body.targetFriendIds : [];

    const validConvIds = [...new Set(rawConvIds.map(String).filter((id) => mongoose.isValidObjectId(id)))];
    const validFriendIds = [...new Set(rawFriendIds.map(String).filter((id) => mongoose.isValidObjectId(id) && id !== meStr))];

    if (validConvIds.length === 0 && validFriendIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one chat, group, or friend to forward to.' });
    }

    if (validConvIds.length + validFriendIds.length > 20) {
      return res.status(400).json({ error: 'You can forward to at most 20 recipients at once.' });
    }

    const targetConversations = [];
    const targetConvIdSet = new Set();

    if (validConvIds.length > 0) {
      const convDocs = await Conversation.find({
        _id: { $in: validConvIds },
        participants: req.user._id,
      });
      for (const c of convDocs) {
        if (c.requestStatus === 'declined') continue;
        if (c.isGroup && c.groupSettings?.onlyAdminsCanMessage && !isGroupAdmin(c, req.user._id)) {
          continue;
        }
        targetConvIdSet.add(c._id.toString());
        targetConversations.push(c);
      }
    }

    if (validFriendIds.length > 0) {
      const meDoc = await User.findById(req.user._id).select('friends blockedUsers').lean();
      const myFriendSet = new Set((meDoc?.friends || []).map((f) => f.toString()));
      const myBlockedSet = new Set((meDoc?.blockedUsers || []).map((b) => b.toString()));

      for (const friendId of validFriendIds) {
        if (myBlockedSet.has(friendId)) continue;
        const peerDoc = await User.findById(friendId).select('friends blockedUsers status').lean();
        if (!peerDoc || peerDoc.status === 'banned' || peerDoc.status === 'suspended') continue;
        if ((peerDoc.blockedUsers || []).some((b) => b.toString() === meStr)) continue;

        const existingThreads = await Conversation.find({
          isGroup: { $ne: true },
          participants: { $all: [req.user._id, friendId], $size: 2 },
        }).sort({ updatedAt: -1 });

        let targetConv =
          existingThreads.find((t) => t.requestStatus === 'active') || existingThreads[0] || null;

        const areFriends =
          myFriendSet.has(friendId) || (peerDoc.friends || []).some((f) => f.toString() === meStr);

        if (targetConv) {
          if (targetConv.requestStatus === 'declined') continue;
          if (areFriends && targetConv.requestStatus !== 'active') {
            targetConv.requestStatus = 'active';
            targetConv.requestedBy = null;
            await targetConv.save();
          }
        } else {
          targetConv = new Conversation({
            isGroup: false,
            participants: [req.user._id, friendId],
            contextType: 'general',
            requestStatus: areFriends ? 'active' : 'pending',
            requestedBy: areFriends ? null : req.user._id,
            unreadCounts: {
              [meStr]: 0,
              [friendId]: 0,
            },
          });
          await targetConv.save();
        }

        if (!targetConvIdSet.has(targetConv._id.toString())) {
          targetConvIdSet.add(targetConv._id.toString());
          targetConversations.push(targetConv);
        }
      }
    }

    if (targetConversations.length === 0) {
      return res.status(400).json({ error: 'No eligible destination conversations found.' });
    }

    const isAudioMessage = sourceMessage.type === 'audio' || Boolean(sourceMessage.audioUrl);
    const copiedAttachment = isAudioMessage ? null : (sourceMessage.attachment || null);
    const copiedText = isAudioMessage ? '' : (typeof sourceMessage.text === 'string' ? sourceMessage.text.trim() : '');
    const copiedType = isAudioMessage ? 'audio' : (!copiedText && copiedAttachment ? 'image' : 'text');
    const snippetText = isAudioMessage
      ? '🎤 Voice message'
      : (copiedText || (copiedAttachment ? 'Sent a photo' : ''));

    const forwardedMessages = [];

    for (const targetConv of targetConversations) {
      const otherIds = targetConv.participants
        .map((p) => p.toString())
        .filter((pid) => pid !== meStr);
      const onlineIds = otherIds.filter((pid) => isUserOnline(pid));
      const now = new Date();

      const forwardedMsg = new Message({
        conversation: targetConv._id,
        sender: req.user._id,
        type: copiedType,
        text: copiedText,
        attachment: copiedAttachment,
        audioUrl: isAudioMessage ? sourceMessage.audioUrl : '',
        audioDuration: isAudioMessage ? (sourceMessage.audioDuration || 0) : 0,
        waveform: isAudioMessage ? (sourceMessage.waveform || []) : [],
        forwarded: true,
        deliveredTo: onlineIds,
        deliveryReceipts: onlineIds.map((pid) => ({ user: pid, deliveredAt: now })),
        readBy: [req.user._id],
      });
      await forwardedMsg.save();

      targetConv.lastMessage = {
        text: snippetText,
        sender: req.user._id,
        createdAt: forwardedMsg.createdAt,
      };
      for (const pid of otherIds) {
        const curUnread = targetConv.unreadCounts.get(pid) || 0;
        targetConv.unreadCounts.set(pid, curUnread + 1);
      }
      await targetConv.save();

      const populated = await fetchPopulatedMessage(forwardedMsg._id);
      forwardedMessages.push(populated);

      await notifyAndBroadcastMessage(
        targetConv,
        populated,
        snippetText,
        isAudioMessage,
        req.user,
        otherIds,
        onlineIds
      );
    }

    res.status(201).json({
      forwardedCount: forwardedMessages.length,
      messages: forwardedMessages,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/conversations/:id/messages/:messageId/react - toggle or change emoji reaction
router.post('/:id/messages/:messageId/react', protect, async (req, res, next) => {
  try {
    const { id: convId, messageId } = req.params;
    const rawEmoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
    if (!mongoose.isValidObjectId(convId) || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ error: 'Invalid conversation or message ID.' });
    }
    if (!rawEmoji || rawEmoji.length > 16) {
      return res.status(400).json({ error: 'Valid reaction emoji is required.' });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((p) => p.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    const message = await Message.findOne({ _id: messageId, conversation: conversation._id });
    if (!message) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    if (message.deletedForEveryone || message.type === 'system') {
      return res.status(400).json({ error: 'Cannot react to this message.' });
    }

    const existingIdx = (message.reactions || []).findIndex(
      (r) => (r.user?._id || r.user).toString() === meStr
    );
    if (existingIdx !== -1) {
      if (message.reactions[existingIdx].emoji === rawEmoji) {
        message.reactions.splice(existingIdx, 1);
      } else {
        message.reactions[existingIdx].emoji = rawEmoji;
      }
    } else {
      message.reactions.push({ user: req.user._id, emoji: rawEmoji });
    }

    await message.save();

    const populated = await fetchPopulatedMessage(message._id);
    const payload = {
      conversationId: conversation._id.toString(),
      messageId: message._id.toString(),
      reactions: populated?.reactions || [],
    };
    emitToRoom(`conversation:${conversation._id}`, 'message:reacted', payload);

    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});

// GET /api/conversations/:id/messages/:messageId/info - group message read/delivery info
router.get('/:id/messages/:messageId/info', protect, async (req, res, next) => {
  try {
    const { id: convId, messageId } = req.params;
    if (!mongoose.isValidObjectId(convId) || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ error: 'Invalid conversation or message ID.' });
    }

    const conversation = await Conversation.findById(convId)
      .populate('participants', PART_FIELDS)
      .lean();
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    const participants = (conversation.participants || []).map((p) => ({
      ...p,
      rollNumber: extractRollNumber(p),
    }));
    if (!participants.some((p) => p._id.toString() === meStr)) {
      return res.status(403).json({ error: 'You are not authorized to access this conversation.' });
    }

    const message = await Message.findOne({ _id: messageId, conversation: conversation._id })
      .populate('readReceipts.user', PART_FIELDS)
      .populate('deliveryReceipts.user', PART_FIELDS)
      .lean();
    if (!message) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    if (message.sender.toString() !== meStr) {
      return res.status(403).json({ error: 'Only the sender can view message delivery info.' });
    }

    const readReceiptMap = new Map();
    for (const rr of message.readReceipts || []) {
      const uid = (rr.user?._id || rr.user)?.toString();
      if (uid && uid !== meStr) {
        readReceiptMap.set(uid, rr.readAt || null);
      }
    }
    const readBySet = new Set((message.readBy || []).map((id) => id.toString()));

    const deliveryReceiptMap = new Map();
    for (const dr of message.deliveryReceipts || []) {
      const uid = (dr.user?._id || dr.user)?.toString();
      if (uid && uid !== meStr) {
        deliveryReceiptMap.set(uid, dr.deliveredAt || null);
      }
    }
    const deliveredToSet = new Set((message.deliveredTo || []).map((id) => id.toString()));

    const readBy = [];
    const deliveredTo = [];

    for (const member of participants) {
      const mid = member._id.toString();
      if (mid === meStr) continue;

      if (readBySet.has(mid) || readReceiptMap.has(mid)) {
        readBy.push({
          _id: member._id,
          name: member.name,
          rollNumber: member.rollNumber,
          avatarUrl: member.avatarUrl || '',
          readAt: readReceiptMap.get(mid) || message.updatedAt || message.createdAt,
        });
      } else {
        const isDelivered = deliveredToSet.has(mid) || deliveryReceiptMap.has(mid);
        deliveredTo.push({
          _id: member._id,
          name: member.name,
          rollNumber: member.rollNumber,
          avatarUrl: member.avatarUrl || '',
          deliveredAt: deliveryReceiptMap.get(mid) || null,
          isDelivered,
        });
      }
    }

    readBy.sort((a, b) => new Date(b.readAt || 0) - new Date(a.readAt || 0));

    res.status(200).json({
      messageId: message._id.toString(),
      readBy,
      deliveredTo,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/conversations/:id - soft delete (creator-only for groups)
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const meStr = req.user._id.toString();
    if (!conversation.participants.map((id) => id.toString()).includes(meStr)) {
      return res.status(403).json({ error: 'You are not authorized to delete this conversation.' });
    }

    if (conversation.isGroup && conversation.createdBy && conversation.createdBy.toString() !== meStr) {
      return res.status(403).json({ error: 'Only the group creator can delete this group.' });
    }

    conversation.isDeleted = true;
    conversation.isActive = false;
    await conversation.save();

    if (conversation.isGroup) {
      const pending = await GroupInvite.find({ conversation: conversation._id, status: 'pending' }).select('invitedUser').lean();
      await GroupInvite.deleteMany({ conversation: conversation._id });
      await Message.updateMany(
        { conversation: conversation._id },
        { $set: { isDeleted: true, isActive: false } }
      );
      emitToRoom(`conversation:${conversation._id}`, 'group:deleted', {
        conversationId: conversation._id.toString(),
      });
      for (const p of pending) {
        emitToUser(p.invitedUser.toString(), 'group:invite_cancelled', {
          conversationId: conversation._id.toString(),
        });
      }
    }

    res.status(200).json({
      message: conversation.isGroup ? 'Group deleted successfully.' : 'Conversation deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
