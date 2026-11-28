const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Ride = require('../models/Ride');
const Conversation = require('../models/Conversation');
const StudyGroup = require('../models/StudyGroup');

let io;
// In-memory cache of live driver locations: rideId -> { coords: { latitude, longitude, heading, speed }, updatedAt }
const driverLocations = new Map();

const initSocket = (server) => {
  io = socketIo(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
      credentials: true
    }
  });

  // JWT Authentication Middleware for Socket.io
  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth && socket.handshake.auth.token) || 
                    (socket.handshake.headers && socket.handshake.headers.authorization) ||
                    socket.handshake.query.token;

      if (!token) {
        return next(new Error('Authentication error: Token missing'));
      }

      // Remove Bearer prefix if it exists
      const actualToken = token.startsWith('Bearer ') ? token.split(' ')[1] : token;

      const decoded = jwt.verify(actualToken, process.env.JWT_ACCESS_SECRET);
      
      const user = await User.findById(decoded.id);

      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }

      if (user.status === 'suspended' || user.status === 'banned') {
        return next(new Error(`Authentication error: Account is ${user.status}`));
      }

      socket.user = user;
      next();
    } catch (err) {
      console.error('Socket auth error:', err.message);
      return next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.user.name} (${socket.id})`);
    socket.join(`user:${socket.user._id.toString()}`);

    // Handle Conversation Join Room with Authorization
    socket.on('conversation:join', async (data, ack) => {
      try {
        const { conversationId } = data || {};
        if (!conversationId || !mongoose.isValidObjectId(conversationId)) {
          if (typeof ack === 'function') ack({ success: false, error: 'Invalid conversation ID' });
          socket.emit('error', { message: 'Invalid conversation ID' });
          return;
        }

        const conversation = await Conversation.findById(conversationId).select('participants isActive isDeleted');
        if (!conversation || conversation.isDeleted || !conversation.isActive) {
          if (typeof ack === 'function') ack({ success: false, error: 'Conversation not found' });
          socket.emit('error', { message: 'Conversation not found' });
          return;
        }

        const isParticipant = conversation.participants.some(
          p => p.toString() === socket.user._id.toString()
        );

        if (!isParticipant) {
          if (typeof ack === 'function') ack({ success: false, error: 'Unauthorized to join conversation' });
          socket.emit('error', { message: 'Unauthorized to join conversation' });
          return;
        }

        for (const room of socket.rooms) {
          if (room.startsWith('conversation:') && room !== `conversation:${conversationId}`) {
            socket.leave(room);
          }
        }
        socket.join(`conversation:${conversationId}`);
        if (typeof ack === 'function') ack({ success: true, room: `conversation:${conversationId}` });
      } catch (err) {
        console.error('conversation:join error:', err);
      }
    });

    // Handle Study Group Join Room with Authorization
    socket.on('studyGroup:join', async (data, ack) => {
      try {
        const { studyGroupId } = data || {};
        if (!studyGroupId || !mongoose.isValidObjectId(studyGroupId)) {
          if (typeof ack === 'function') ack({ success: false, error: 'Invalid study group ID' });
          socket.emit('error', { message: 'Invalid study group ID' });
          return;
        }

        const group = await StudyGroup.findById(studyGroupId).select('members isActive isDeleted');
        if (!group || group.isDeleted || !group.isActive) {
          if (typeof ack === 'function') ack({ success: false, error: 'Study group not found' });
          socket.emit('error', { message: 'Study group not found' });
          return;
        }

        const isMember = group.members.some(
          m => m.toString() === socket.user._id.toString()
        );

        if (!isMember) {
          if (typeof ack === 'function') ack({ success: false, error: 'Unauthorized to join study group' });
          socket.emit('error', { message: 'Unauthorized to join study group' });
          return;
        }

        for (const room of socket.rooms) {
          if (room.startsWith('studyGroup:') && room !== `studyGroup:${studyGroupId}`) {
            socket.leave(room);
          }
        }
        socket.join(`studyGroup:${studyGroupId}`);
        if (typeof ack === 'function') ack({ success: true, room: `studyGroup:${studyGroupId}` });
      } catch (err) {
        console.error('studyGroup:join error:', err);
      }
    });

    // Handle Ride Room Join with Authorization (Only driver or confirmed passengers)
    socket.on('ride:join', async (data, ack) => {
      try {
        const { rideId } = data || {};
        if (!rideId || !mongoose.isValidObjectId(rideId)) {
          if (typeof ack === 'function') ack({ success: false, error: 'Invalid ride ID' });
          socket.emit('error', { message: 'Invalid ride ID' });
          return;
        }

        const ride = await Ride.findById(rideId).select('driver passengers status isActive isDeleted');
        if (!ride || ride.isDeleted || !ride.isActive) {
          if (typeof ack === 'function') ack({ success: false, error: 'Ride not found' });
          socket.emit('error', { message: 'Ride not found' });
          return;
        }

        const isDriver = ride.driver.toString() === socket.user._id.toString();
        const isConfirmedPassenger = ride.passengers && ride.passengers.some(
          p => p.user && p.user.toString() === socket.user._id.toString() && p.status === 'confirmed'
        );

        if (!isDriver && !isConfirmedPassenger) {
          if (typeof ack === 'function') ack({ success: false, error: 'Unauthorized to join ride room' });
          socket.emit('error', { message: 'Unauthorized to join ride room' });
          return;
        }

        socket.join(`ride:${rideId}`);
        if (typeof ack === 'function') ack({ success: true, room: `ride:${rideId}` });
        console.log(`User ${socket.user.name} joined ride room: ${rideId}`);

        // Immediately send last known driver location if available
        if (driverLocations.has(rideId.toString())) {
          const cached = driverLocations.get(rideId.toString());
          socket.emit('ride:location', {
            rideId: rideId.toString(),
            coords: cached.coords,
            driverId: cached.driverId,
            timestamp: cached.updatedAt
          });
        }
      } catch (err) {
        console.error('ride:join error:', err);
      }
    });

    // Handle Ride Room Leave
    socket.on('ride:leave', (data) => {
      const { rideId } = data || {};
      if (!rideId) return;

      socket.leave(`ride:${rideId}`);
      console.log(`User ${socket.user.name} left ride room: ${rideId}`);
    });

    // Handle Peer-Shared Live Location from Driver (Only actual driver can emit location)
    socket.on('ride:location', async (data, ack) => {
      try {
        const { rideId, coords } = data || {};
        if (!rideId || !coords || !mongoose.isValidObjectId(rideId)) {
          if (typeof ack === 'function') ack({ success: false, error: 'Invalid data' });
          return;
        }

        const ride = await Ride.findById(rideId).select('driver status isActive isDeleted');
        if (!ride || ride.isDeleted || !ride.isActive) {
          if (typeof ack === 'function') ack({ success: false, error: 'Ride not found' });
          socket.emit('error', { message: 'Ride not found' });
          return;
        }

        const isDriver = ride.driver.toString() === socket.user._id.toString();
        if (!isDriver) {
          if (typeof ack === 'function') ack({ success: false, error: 'Unauthorized: Only the driver can publish ride location' });
          socket.emit('error', { message: 'Unauthorized: Only the driver can publish ride location' });
          return;
        }

        const payload = {
          rideId: rideId.toString(),
          coords: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            heading: coords.heading || 0,
            speed: coords.speed || 0
          },
          driverId: socket.user._id,
          updatedAt: Date.now()
        };

        // Cache latest position for fast ETA queries and reconnects
        driverLocations.set(rideId.toString(), payload);

        // Broadcast location to all passengers in the ride room (excluding driver's own socket)
        socket.to(`ride:${rideId}`).emit('ride:location', {
          rideId: rideId.toString(),
          coords: payload.coords,
          driverId: socket.user._id,
          timestamp: payload.updatedAt
        });

        if (typeof ack === 'function') ack({ success: true });
      } catch (err) {
        console.error('ride:location error:', err);
      }
    });

    // Handle Typing Indicators
    socket.on('typing:start', (data) => {
      const { conversationId, studyGroupId } = data || {};
      if (conversationId && socket.rooms.has(`conversation:${conversationId}`)) {
        socket.to(`conversation:${conversationId}`).emit('typing:start', { conversationId, userId: socket.user._id });
      } else if (studyGroupId && socket.rooms.has(`studyGroup:${studyGroupId}`)) {
        socket.to(`studyGroup:${studyGroupId}`).emit('typing:start', { studyGroupId, userId: socket.user._id });
      }
    });

    socket.on('typing:stop', (data) => {
      const { conversationId, studyGroupId } = data || {};
      if (conversationId && socket.rooms.has(`conversation:${conversationId}`)) {
        socket.to(`conversation:${conversationId}`).emit('typing:stop', { conversationId, userId: socket.user._id });
      } else if (studyGroupId && socket.rooms.has(`studyGroup:${studyGroupId}`)) {
        socket.to(`studyGroup:${studyGroupId}`).emit('typing:stop', { studyGroupId, userId: socket.user._id });
      }
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.user.name} (${socket.id})`);
    });
  });

  return io;
};

const getIo = () => {
  return io;
};

const emitToRoom = (room, event, data) => {
  if (io) {
    io.to(room).emit(event, data);
  }
};

const emitToUser = (userId, event, data) => {
  if (io && userId) {
    io.to(`user:${userId.toString()}`).emit(event, data);
  }
};

const getDriverLocation = (rideId) => {
  return driverLocations.get(rideId) || null;
};

const clearDriverLocation = (rideId) => {
  driverLocations.delete(rideId);
};

module.exports = {
  initSocket,
  getIo,
  emitToRoom,
  emitToUser,
  getDriverLocation,
  clearDriverLocation
};
