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
});
