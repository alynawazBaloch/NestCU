process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.test'), override: true });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const { test, expect } = require('@playwright/test');
const { io } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const Conversation = require('../src/models/Conversation');
const StudyGroup = require('../src/models/StudyGroup');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Socket Security & Real-Time Authorization Tests', () => {
  let tokenA, tokenB, tokenUnrelated;
  let userA, userB, userUnrelated;
  let jwtSecret;
  const socketsToClose = [];

  const connectSocket = (token) => {
    return new Promise((resolve, reject) => {
      const socket = io(`http://127.0.0.1:${process.env.PORT || 5001}`, {
        auth: { token },
        transports: ['websocket'],
        forceNew: true,
        reconnection: false
      });
      socketsToClose.push(socket);

      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', (err) => resolve({ error: err.message, socket }));
    });
  };

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    const users = await User.create([
      {
        name: 'Student A',
        email: 'fa23-bcs-101@cuiatk.edu.pk',
        password: 'Password123!',
        role: 'student',
        verified: true,
        isEmailVerified: true
      },
      {
        name: 'Student B',
        email: 'fa23-bcs-102@cuiatk.edu.pk',
        password: 'Password123!',
        role: 'student',
        verified: true,
        isEmailVerified: true
      },
      {
        name: 'Student C',
        email: 'fa23-bcs-103@cuiatk.edu.pk',
        password: 'Password123!',
        role: 'student',
        verified: true,
        isEmailVerified: true
      }
    ]);

    userA = users[0];
    userB = users[1];
    userUnrelated = users[2];

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
    tokenUnrelated = jwt.sign({ id: userUnrelated._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterEach(() => {
    while (socketsToClose.length > 0) {
      const s = socketsToClose.pop();
      try {
        if (s && s.disconnect) s.disconnect();
      } catch (e) {}
    }
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. Connecting without token is rejected by socket auth middleware', async () => {
    const res = await connectSocket(null);
    expect(res.error).toBeDefined();
    expect(res.error).toContain('Authentication error');
  });

  test('2. Connecting with valid token connects successfully', async () => {
    const socket = await connectSocket(tokenA);
    expect(socket.connected).toBe(true);
  });

  test('3. Student B (not in the ride) is REFUSED from joining A\'s ride room', async () => {
    const ride = await Ride.create({
      driver: userA._id,
      from: { address: 'Campus' },
      to: { address: 'Hostel City' },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      passengers: []
    });

    const socketB = await connectSocket(tokenB);
    expect(socketB.connected).toBe(true);

    const result = await new Promise((resolve) => {
      socketB.on('error', (err) => resolve({ error: err.message }));
      socketB.emit('ride:join', { rideId: ride._id.toString() }, (ack) => {
        resolve(ack);
      });
      setTimeout(() => resolve({ timeout: true }), 3000);
    });

    // Must be rejected
    const isRejected = (result.error && result.error.includes('Unauthorized')) || (result.success === false);
    expect(isRejected).toBe(true);
  });

  test('4. Ride driver can successfully join ride room', async () => {
    const ride = await Ride.create({
      driver: userA._id,
      from: { address: 'Campus' },
      to: { address: 'Hostel City' },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      passengers: []
    });

    const socketA = await connectSocket(tokenA);
    expect(socketA.connected).toBe(true);

    const result = await new Promise((resolve) => {
      socketA.emit('ride:join', { rideId: ride._id.toString() }, (ack) => {
        resolve(ack);
      });
      setTimeout(() => resolve({ timeout: true }), 3000);
    });

    expect(result.success).toBe(true);
    expect(result.room).toBe(`ride:${ride._id}`);
  });

  test('5. Unauthorized user cannot spoof ride location', async () => {
    const ride = await Ride.create({
      driver: userA._id,
      from: { address: 'Campus' },
      to: { address: 'Hostel City' },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      passengers: []
    });

    const socketB = await connectSocket(tokenB);
    expect(socketB.connected).toBe(true);

    const spoofResult = await new Promise((resolve) => {
      socketB.on('error', (err) => resolve({ error: err.message }));
      socketB.emit('ride:location', {
        rideId: ride._id.toString(),
        coords: { latitude: 33.77, longitude: 72.35 }
      }, (ack) => {
        resolve(ack);
      });
      setTimeout(() => resolve({ timeout: true }), 3000);
    });

    const isRejected = (spoofResult.error && spoofResult.error.includes('Unauthorized')) || (spoofResult.success === false);
    expect(isRejected).toBe(true);
  });

  test('6. Confirmed passenger receives driver location broadcast', async () => {
    const ride = await Ride.create({
      driver: userA._id,
      from: { address: 'Campus' },
      to: { address: 'Hostel City' },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 2,
      passengers: [
        { user: userB._id, status: 'confirmed', requestedAt: new Date() }
      ]
    });

    const socketA = await connectSocket(tokenA);
    const socketB = await connectSocket(tokenB);

    // B joins room as confirmed passenger
    const joinResult = await new Promise((resolve) => {
      socketB.emit('ride:join', { rideId: ride._id.toString() }, (ack) => {
        resolve(ack);
      });
    });
    expect(joinResult.success).toBe(true);

    // Setup listener on B
    const locationPromise = new Promise((resolve) => {
      socketB.on('ride:location', (data) => resolve(data));
      setTimeout(() => resolve(null), 4000);
    });

    // Driver emits location
    socketA.emit('ride:location', {
      rideId: ride._id.toString(),
      coords: { latitude: 33.772, longitude: 72.365, heading: 45, speed: 30 }
    });

    const received = await locationPromise;
    expect(received).not.toBeNull();
    expect(received.rideId).toBe(ride._id.toString());
    expect(received.coords.latitude).toBe(33.772);
  });

  test('7. Non-member cannot join conversation room', async () => {
    const conversation = await Conversation.create({
      participants: [userA._id, userB._id]
    });

    const socketUnrelated = await connectSocket(tokenUnrelated);
    const joinResult = await new Promise((resolve) => {
      socketUnrelated.on('error', (err) => resolve({ error: err.message }));
      socketUnrelated.emit('conversation:join', { conversationId: conversation._id.toString() }, (ack) => {
        resolve(ack);
      });
      setTimeout(() => resolve({ timeout: true }), 3000);
    });

    const isRejected = (joinResult.error && joinResult.error.includes('Unauthorized')) || (joinResult.success === false);
    expect(isRejected).toBe(true);
  });

  test('8. Non-member cannot join study group room', async () => {
    const group = await StudyGroup.create({
      name: 'Algorithm Wizards',
      subject: 'Algorithms',
      courseCode: 'CSC301',
      createdBy: userA._id,
      members: [userA._id, userB._id]
    });

    const socketUnrelated = await connectSocket(tokenUnrelated);
    const joinResult = await new Promise((resolve) => {
      socketUnrelated.on('error', (err) => resolve({ error: err.message }));
      socketUnrelated.emit('studyGroup:join', { studyGroupId: group._id.toString() }, (ack) => {
        resolve(ack);
      });
      setTimeout(() => resolve({ timeout: true }), 3000);
    });

    const isRejected = (joinResult.error && joinResult.error.includes('Unauthorized')) || (joinResult.success === false);
    expect(isRejected).toBe(true);
  });

  test('9. Real-time WhatsApp receipts: online recipient triggers message:delivered and conversation:read emits message:read', async ({ request }) => {
    const conversation = await Conversation.create({
      participants: [userA._id, userB._id]
    });

    const socketA = await connectSocket(tokenA);
    const socketB = await connectSocket(tokenB);
    expect(socketA.connected).toBe(true);
    expect(socketB.connected).toBe(true);

    // Join conversation room for A (sender)
    await new Promise((resolve) => {
      socketA.emit('conversation:join', { conversationId: conversation._id.toString() }, resolve);
    });

    const deliveredPromise = new Promise((resolve) => {
      socketA.on('message:delivered', (data) => resolve(data));
      setTimeout(() => resolve(null), 4000);
    });

    // User A sends a message while User B has an active socket connection
    const sendRes = await request.post(`/api/conversations/${conversation._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Live receipt test message' }
    });
    expect(sendRes.status()).toBe(201);
    const sendBody = await sendRes.json();
    expect(sendBody.message.deliveredTo.map(String)).toContain(userB._id.toString());

    const deliveredEvt = await deliveredPromise;
    expect(deliveredEvt).not.toBeNull();
    expect(deliveredEvt.conversationId).toBe(conversation._id.toString());
    expect(deliveredEvt.userId).toBe(userB._id.toString());
    expect(deliveredEvt.messageIds).toContain(sendBody.message._id.toString());

    // Now User B marks conversation read over socket -> User A receives message:read
    const readPromise = new Promise((resolve) => {
      socketA.on('message:read', (data) => resolve(data));
      setTimeout(() => resolve(null), 4000);
    });

    const readAck = await new Promise((resolve) => {
      socketB.emit('conversation:read', { conversationId: conversation._id.toString() }, resolve);
      setTimeout(() => resolve({ timeout: true }), 4000);
    });
    expect(readAck.success).toBe(true);

    const readEvt = await readPromise;
    expect(readEvt).not.toBeNull();
    expect(readEvt.conversationId).toBe(conversation._id.toString());
    expect(readEvt.readByUserId).toBe(userB._id.toString());

    // Non-member C cannot emit conversation:read or message:ack_delivered
    const socketUnrelated = await connectSocket(tokenUnrelated);
    const forbidAck = await new Promise((resolve) => {
      socketUnrelated.emit('conversation:read', { conversationId: conversation._id.toString() }, resolve);
      setTimeout(() => resolve({ timeout: true }), 3000);
    });
    expect(forbidAck.success).toBe(false);
  });
});
