const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.resolve(__dirname, '../../.env.test'), override: true });

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const mongoose = require('mongoose');
const User = require('../../src/models/User');
const OTP = require('../../src/models/OTP');
const Ride = require('../../src/models/Ride');
const RideRequest = require('../../src/models/RideRequest');
const Hostel = require('../../src/models/Hostel');
const HostelReview = require('../../src/models/HostelReview');
const Book = require('../../src/models/Book');
const TechItem = require('../../src/models/TechItem');
const Review = require('../../src/models/Review');
const BannedEmail = require('../../src/models/BannedEmail');
const Notification = require('../../src/models/Notification');
const RefreshToken = require('../../src/models/RefreshToken');
const FriendRequest = require('../../src/models/FriendRequest');
const Conversation = require('../../src/models/Conversation');
const GroupInvite = require('../../src/models/GroupInvite');
const Message = require('../../src/models/Message');

const connectDB = async () => {
  if (mongoose.connection.readyState === 0) {
    const MONGODB_URI = process.env.MONGODB_URI;

    if (!MONGODB_URI) {
      throw new Error('FATAL: MONGODB_URI is not set. Ensure .env.test is configured with a valid test database URI.');
    }

    const dbMatch = MONGODB_URI.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/i);
    const uriDbName = dbMatch ? decodeURIComponent(dbMatch[1]) : '';
    if (uriDbName !== 'nestcu_test') {
      throw new Error(`FATAL SECURITY GUARD: Automated tests must strictly connect to "nestcu_test" (got "${uriDbName || 'none'}"). Aborting immediately.`);
    }

    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    if (mongoose.connection.name !== 'nestcu_test') {
      const connectedDb = mongoose.connection.name;
      await mongoose.disconnect();
      throw new Error(`FATAL SECURITY GUARD: Connected database "${connectedDb}" is not "nestcu_test". Aborting immediately.`);
    }
    await User.init();
  }
};

const clearDatabase = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SECURITY VIOLATION: clearDatabase() refused to run because NODE_ENV=production.');
  }

  await connectDB();

  const dbName = mongoose.connection.name;
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(`SECURITY VIOLATION: clearDatabase() refused to run on non-test database "${dbName}". Target database name MUST end with "_test".`);
  }

  await Promise.all([
    User.collection.deleteMany({}),
    OTP.collection.deleteMany({}),
    Ride.collection.deleteMany({}),
    RideRequest.collection.deleteMany({}),
    Hostel.collection.deleteMany({}),
    HostelReview.collection.deleteMany({}),
    Book.collection.deleteMany({}),
    TechItem.collection.deleteMany({}),
    Review.collection.deleteMany({}),
    BannedEmail.collection.deleteMany({}),
    Notification.collection.deleteMany({}),
    RefreshToken.collection.deleteMany({}),
    FriendRequest.collection.deleteMany({}),
    Conversation.collection.deleteMany({}),
    GroupInvite.collection.deleteMany({}),
    Message.collection.deleteMany({})
  ]);
};

const getLatestOTP = async (email, purpose) => {
  await connectDB();
  return await OTP.findOne({ email, purpose }).sort({ createdAt: -1 });
};

const getUserCountByEmail = async (email) => {
  await connectDB();
  const cleanEmail = email.trim().toLowerCase();
  return await User.collection.countDocuments({ email: cleanEmail });
};

const closeDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

module.exports = {
  connectDB,
  clearDatabase,
  getLatestOTP,
  getUserCountByEmail,
  closeDB
};
