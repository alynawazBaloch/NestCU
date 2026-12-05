const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Conversation = require('../src/models/Conversation');
const Message = require('../src/models/Message');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Messaging Subsystem Security & Boundary Tests', () => {
  let tokenA, tokenB, tokenC;
  let userA, userB, userC;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    // Create User A
    userA = new User({
      name: 'User A',
      email: 'fa23-bcs-901@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '1st Year',
      role: 'student',
      verified: true
    });
    await userA.save();

    // Create User B
    userB = new User({
      name: 'User B',
      email: 'fa23-bcs-902@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year',
      role: 'student',
      verified: true
    });
    await userB.save();

    // Create User C
    userC = new User({
      name: 'User C',
      email: 'fa23-bcs-903@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '3rd Year',
      role: 'student',
      verified: true
    });
    await userC.save();

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
    tokenC = jwt.sign({ id: userC._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. POST /api/conversations without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/conversations', {
      data: {
        recipientId: userB._id
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. GET /api/conversations without auth returns 401', async ({ request }) => {
    const res = await request.get('/api/conversations');
    expect(res.status()).toBe(401);
  });

  test('3. Message constraints: User C cannot send a message to a conversation they are not a participant of (403)', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    const res = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenC}` },
      data: { text: 'Hello, this is User C trying to hack your conversation!' }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You are not authorized to send messages in this conversation.');
  });

  test('4. Participant boundary: User C cannot read messages of a conversation they are not a participant of (403)', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    const res = await request.get(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenC}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You are not authorized to view this conversation.');
  });

  test('5. Participant boundary: User C cannot delete a conversation they are not a participant of (403)', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    const res = await request.delete(`/api/conversations/${conv._id}`, {
      headers: { Authorization: `Bearer ${tokenC}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You are not authorized to delete this conversation.');
  });

  test('6. Message length validation: Empty message body or message exceeding 1000 characters returns 400', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    // Test empty message
    const resEmpty = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: '  ' }
    });
    expect(resEmpty.status()).toBe(400);

    // Test message exceeding 1000 characters
    const longText = 'a'.repeat(1001);
    const resLong = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: longText }
    });
    expect(resLong.status()).toBe(400);
  });

  test('7. XSS sanitization: XSS tags like <script> are sanitized/removed', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    const res = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Check this out: <script>alert("XSS")</script>' }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    // Verify that the body text does not contain <script> (it is sanitized by xss-clean)
    expect(body.message.text).not.toContain('<script>');
  });

  test('8. Delivery & Read receipts: message starts sent (readBy=[sender], deliveredTo=[]), updates deliveredTo on recipient fetch, and updates readBy on PUT /read', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    // User A sends while User B is offline -> readBy=[A], deliveredTo=[]
    const sendRes = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Hey, is this still available?' }
    });
    expect(sendRes.status()).toBe(201);
    const sendBody = await sendRes.json();
    expect(sendBody.message.readBy.map(String)).toEqual([userA._id.toString()]);
    expect(sendBody.message.deliveredTo).toEqual([]);

    // User B fetches messages -> User B added to deliveredTo (not yet readBy)
    const getRes = await request.get(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getRes.status()).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.messages[0].deliveredTo.map(String)).toContain(userB._id.toString());
    expect(getBody.messages[0].readBy.map(String)).not.toContain(userB._id.toString());

    // User B marks conversation read -> User B added to both deliveredTo and readBy
    const readRes = await request.put(`/api/conversations/${conv._id}/read`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(readRes.status()).toBe(200);

    const updatedMsg = await Message.findById(sendBody.message._id);
    expect(updatedMsg.deliveredTo.map(String)).toContain(userB._id.toString());
    expect(updatedMsg.readBy.map(String)).toContain(userB._id.toString());

    // User C cannot mark conversation read (403)
    const forbidRead = await request.put(`/api/conversations/${conv._id}/read`, {
      headers: { Authorization: `Bearer ${tokenC}` }
    });
    expect(forbidRead.status()).toBe(403);
  });

  test('9. Voice note upload & validation: audio message saves type=audio, Cloudinary video URL, duration/waveform, empty text, and rejects invalid audio files', async ({ request }) => {
    const conv = new Conversation({
      participants: [userA._id, userB._id]
    });
    await conv.save();

    // Valid voice note (.m4a multipart upload)
    const fakeM4aBuffer = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4D, 0x34, 0x41, 0x20]);
    const validRes = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        audio: {
          name: 'voice-note.m4a',
          mimeType: 'audio/m4a',
          buffer: fakeM4aBuffer,
        },
        audioDuration: '7',
        waveform: JSON.stringify([0.2, 0.5, 0.85, 0.4, 0.9, 0.3]),
      }
    });
    expect(validRes.status()).toBe(201);
    const validBody = await validRes.json();
    expect(validBody.message.type).toBe('audio');
    expect(validBody.message.text).toBe('');
    expect(validBody.message.audioUrl).toContain('/video/upload/');
    expect(validBody.message.audioDuration).toBe(7);
    expect(validBody.message.waveform).toEqual([0.2, 0.5, 0.85, 0.4, 0.9, 0.3]);

    const updatedConv = await Conversation.findById(conv._id);
    expect(updatedConv.lastMessage.text).toBe('🎤 Voice message');

    // Disguised executable or invalid MIME uploaded as audio must be rejected (400)
    const badRes = await request.post(`/api/conversations/${conv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        audio: {
          name: 'payload.exe',
          mimeType: 'application/x-msdownload',
          buffer: Buffer.from('MZ\x90\x00\x03\x00\x00\x00'),
        },
      }
    });
    expect(badRes.status()).toBe(400);
  });

  test('10. Message interactions: replyTo, 15m edit, react, forward, group info, delete for me / everyone & authorization boundaries', async ({ request }) => {
    const groupConv = new Conversation({
      participants: [userA._id, userB._id, userC._id],
      isGroup: true,
      groupName: 'CS Study Group',
      createdBy: userA._id,
      admins: [userA._id],
    });
    await groupConv.save();

    const targetConv = new Conversation({
      participants: [userA._id, userB._id],
    });
    await targetConv.save();

    // 1. User A sends original text message
    const firstRes = await request.post(`/api/conversations/${groupConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Original announcement text' },
    });
    expect(firstRes.status()).toBe(201);
    const firstMsg = (await firstRes.json()).message;

    // 2. User B replies with replyTo
    const replyRes = await request.post(`/api/conversations/${groupConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Got it, thanks!', replyTo: firstMsg._id },
    });
    expect(replyRes.status()).toBe(201);
    const replyMsg = (await replyRes.json()).message;
    expect(replyMsg.replyTo?._id).toBe(firstMsg._id);
    expect(replyMsg.replyTo?.text).toBe('Original announcement text');

    // 3. Edit: non-sender (User B) cannot edit A's message (403); sender A can edit within 15m
    const badEditRes = await request.patch(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Hacked text' },
    });
    expect(badEditRes.status()).toBe(403);

    const goodEditRes = await request.patch(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Updated announcement text' },
    });
    expect(goodEditRes.status()).toBe(200);
    const editedBody = await goodEditRes.json();
    expect(editedBody.message.text).toBe('Updated announcement text');
    expect(editedBody.message.edited).toBe(true);

    // 4. React: User B adds ❤️ then toggles it off
    const reactAddRes = await request.post(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/react`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { emoji: '❤️' },
    });
    expect(reactAddRes.status()).toBe(200);
    expect((await reactAddRes.json()).reactions.length).toBe(1);

    const reactOffRes = await request.post(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/react`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { emoji: '❤️' },
    });
    expect(reactOffRes.status()).toBe(200);
    expect((await reactOffRes.json()).reactions.length).toBe(0);

    // 5. Forward User A's edited message to targetConv
    const forwardRes = await request.post(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/forward`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { targetConversationIds: [targetConv._id.toString()] },
    });
    expect(forwardRes.status()).toBe(201);
    const fwdBody = await forwardRes.json();
    expect(fwdBody.forwardedCount).toBe(1);
    expect(fwdBody.messages[0].forwarded).toBe(true);
    expect(fwdBody.messages[0].text).toBe('Updated announcement text');

    // 6. Group Info: User B marks group read, User C has not -> B in readBy, C in deliveredTo
    await request.put(`/api/conversations/${groupConv._id}/read`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const infoForbiddenRes = await request.get(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/info`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(infoForbiddenRes.status()).toBe(403);

    const infoRes = await request.get(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/info`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(infoRes.status()).toBe(200);
    const infoBody = await infoRes.json();
    expect(infoBody.readBy.some((u) => u._id === userB._id.toString() && u.readAt)).toBe(true);
    expect(infoBody.deliveredTo.some((u) => u._id === userC._id.toString())).toBe(true);

    // 7. Delete for Me (only hides for User C) & Delete for Everyone (rejects B=403, succeeds for A)
    const delMeRes = await request.post(`/api/conversations/${groupConv._id}/messages/${replyMsg._id}/delete`, {
      headers: { Authorization: `Bearer ${tokenC}` },
      data: { mode: 'me' },
    });
    expect(delMeRes.status()).toBe(200);

    const cMsgs = (await (await request.get(`/api/conversations/${groupConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    })).json()).messages;
    expect(cMsgs.some((m) => m._id === replyMsg._id)).toBe(false);

    const aMsgs = (await (await request.get(`/api/conversations/${groupConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json()).messages;
    expect(aMsgs.some((m) => m._id === replyMsg._id)).toBe(true);

    const badDelEveryone = await request.post(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/delete`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { mode: 'everyone' },
    });
    expect(badDelEveryone.status()).toBe(403);

    const goodDelEveryone = await request.post(`/api/conversations/${groupConv._id}/messages/${firstMsg._id}/delete`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { mode: 'everyone' },
    });
    expect(goodDelEveryone.status()).toBe(200);
    expect((await goodDelEveryone.json()).deletedForEveryone).toBe(true);

    const updatedConv = await Conversation.findById(groupConv._id);
    // Note: replyMsg is newer than firstMsg so lastMessage remains replyMsg's text,
    // while deleted firstMsg clears its text in DB
    const deletedDoc = await Message.findById(firstMsg._id).lean();
    expect(deletedDoc.deletedForEveryone).toBe(true);
    expect(deletedDoc.text).toBe('');
    expect(updatedConv).toBeTruthy();

    // 8. Expired 15-minute edit window rejected (403)
    await Message.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(replyMsg._id) },
      { $set: { createdAt: new Date(Date.now() - 20 * 60 * 1000) } }
    );
    const expiredEdit = await request.patch(`/api/conversations/${groupConv._id}/messages/${replyMsg._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Too late edit' },
    });
    expect(expiredEdit.status()).toBe(403);

    // 9. Normal 1-on-1 Direct Chat Delete for Me & Delete for Everyone
    const fwdMsgId = fwdBody.messages[0]._id;
    const directDelMe = await request.post(`/api/conversations/${targetConv._id}/messages/${fwdMsgId}/delete`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { mode: 'me' },
    });
    expect(directDelMe.status()).toBe(200);
    expect((await directDelMe.json()).mode).toBe('me');

    const bDirectMsgs = (await (await request.get(`/api/conversations/${targetConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    })).json()).messages;
    expect(bDirectMsgs.some((m) => m._id === fwdMsgId)).toBe(false);

    const aDirectMsgs = (await (await request.get(`/api/conversations/${targetConv._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json()).messages;
    expect(aDirectMsgs.some((m) => m._id === fwdMsgId)).toBe(true);

    const directDelEveryoneForbidden = await request.post(`/api/conversations/${targetConv._id}/messages/${fwdMsgId}/delete`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { mode: 'everyone' },
    });
    expect(directDelEveryoneForbidden.status()).toBe(403);

    const directDelEveryone = await request.post(`/api/conversations/${targetConv._id}/messages/${fwdMsgId}/delete`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { mode: 'everyone' },
    });
    expect(directDelEveryone.status()).toBe(200);
    expect((await directDelEveryone.json()).mode).toBe('everyone');

    const refreshedDirectConv = await Conversation.findById(targetConv._id).lean();
    expect(refreshedDirectConv.lastMessage.text).toBe('🚫 This message was deleted');
  });
});
