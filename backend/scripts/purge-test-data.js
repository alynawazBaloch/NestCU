/**
 * purge-test-data.js
 * Safely removes dummy test accounts and mock listings from non-production databases.
 * Refuses to run in production and requires explicit --confirm flag.
 *
 * Usage:
 *   node scripts/purge-test-data.js --confirm
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

require('dotenv').config();
const mongoose = require('mongoose');

if (process.env.NODE_ENV === 'production') {
  console.error('\n❌ REFUSED: purge-test-data cannot be run when NODE_ENV=production.');
  process.exit(1);
}

const args = process.argv.slice(2);
if (!args.includes('--confirm')) {
  console.error('\n⚠️  SAFETY NOTICE: purge-test-data will delete mock students and test listings.');
  console.error('To proceed, you must pass the --confirm flag:');
  console.error('   node scripts/purge-test-data.js --confirm\n');
  process.exit(1);
}

// Models
const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const Hostel = require('../src/models/Hostel');
const Book = require('../src/models/Book');
const TechItem = require('../src/models/TechItem');
const StudyResource = require('../src/models/StudyResource');
const OTP = require('../src/models/OTP');
const Notification = require('../src/models/Notification');
const Conversation = require('../src/models/Conversation');
const Message = require('../src/models/Message');

async function purge() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('FATAL: MONGODB_URI missing.');
    process.exit(1);
  }

  console.log('Connecting to database...');
  await mongoose.connect(uri);
  console.log(`Connected to: ${mongoose.connection.name}`);

  const dbName = mongoose.connection.name;
  if (!dbName || !dbName.endsWith('_test')) {
    console.error(`\n❌ REFUSED: purge-test-data can only run on databases ending in "_test" (connected to "${dbName}").`);
    await mongoose.disconnect();
    process.exit(1);
  }

  // Test patterns to clean up
  const testEmailPatterns = [
    /fa23-bcs-10[1-9]@cuiatk\.edu\.pk/i,
    /test/i,
    /mock/i,
    /@example\.com/i
  ];

  console.log('Finding test users matching patterns...');
  const testUsers = await User.find({
    $or: testEmailPatterns.map(p => ({ email: p }))
  }).select('_id email name');

  const testUserIds = testUsers.map(u => u._id);
  console.log(`Found ${testUsers.length} test user accounts:`, testUsers.map(u => u.email).join(', '));

  if (testUserIds.length > 0) {
    const ridesDeleted = await Ride.deleteMany({ driver: { $in: testUserIds } });
    const hostelsDeleted = await Hostel.deleteMany({ owner: { $in: testUserIds } });
    const booksDeleted = await Book.deleteMany({ seller: { $in: testUserIds } });
    const techDeleted = await TechItem.deleteMany({ seller: { $in: testUserIds } });
    const resourcesDeleted = await StudyResource.deleteMany({ uploader: { $in: testUserIds } });
    const notifsDeleted = await Notification.deleteMany({ user: { $in: testUserIds } });
    const otpsDeleted = await OTP.deleteMany({
      email: { $in: testUsers.map(u => u.email) }
    });
    const usersDeleted = await User.deleteMany({ _id: { $in: testUserIds } });

    console.log('\n🧹 Purge Summary:');
    console.log(`   - Users deleted       : ${usersDeleted.deletedCount}`);
    console.log(`   - Rides deleted       : ${ridesDeleted.deletedCount}`);
    console.log(`   - Hostels deleted     : ${hostelsDeleted.deletedCount}`);
    console.log(`   - Books deleted       : ${booksDeleted.deletedCount}`);
    console.log(`   - Tech items deleted  : ${techDeleted.deletedCount}`);
    console.log(`   - Resources deleted   : ${resourcesDeleted.deletedCount}`);
    console.log(`   - Notifications       : ${notifsDeleted.deletedCount}`);
    console.log(`   - OTPs purged         : ${otpsDeleted.deletedCount}`);
  } else {
    console.log('No test users found to purge.');
  }

  await mongoose.disconnect();
  console.log('\nPurge operation completed safely.');
  process.exit(0);
}

purge().catch(err => {
  console.error('Fatal purge error:', err);
  process.exit(1);
});
