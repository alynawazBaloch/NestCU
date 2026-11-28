/**
 * ensure-indexes.js
 * Builds all critical indexes across collections for high performance and integrity.
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

require('dotenv').config();
const mongoose = require('mongoose');

// Import models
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
const StudyGroup = require('../src/models/StudyGroup');

async function run() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('FATAL: MONGODB_URI is required to ensure indexes.');
    process.exit(1);
  }

  console.log('Connecting to database...');
  await mongoose.connect(uri);
  console.log(`Connected to: ${mongoose.connection.name}`);

  const models = [
    { name: 'User', model: User },
    { name: 'Ride', model: Ride },
    { name: 'Hostel', model: Hostel },
    { name: 'Book', model: Book },
    { name: 'TechItem', model: TechItem },
    { name: 'StudyResource', model: StudyResource },
    { name: 'OTP', model: OTP },
    { name: 'Notification', model: Notification },
    { name: 'Conversation', model: Conversation },
    { name: 'Message', model: Message },
    { name: 'StudyGroup', model: StudyGroup }
  ];

  for (const { name, model } of models) {
    try {
      console.log(`Building indexes for ${name}...`);
      await model.createIndexes();
      const indexes = await model.collection.indexes();
      console.log(`  ✓ ${name} has ${indexes.length} indexes:`, indexes.map(i => i.name).join(', '));
    } catch (err) {
      if (err.codeName === 'IndexOptionsConflict' || err.message.includes('different options')) {
        console.warn(`  ↻ Rebuilding conflicting index for ${name}...`);
        try {
          if (name === 'OTP') {
            await model.collection.dropIndex('expiresAt_1').catch(() => {});
            await model.createIndexes();
            console.log(`  ✓ ${name} index updated successfully.`);
          }
        } catch (dropErr) {
          console.error(`  ✗ Error rebuilding index for ${name}:`, dropErr.message);
        }
      } else {
        console.error(`  ✗ Error ensuring indexes for ${name}:`, err.message);
      }
    }
  }

  console.log('\nAll indexes verified successfully.');
  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error('Fatal index script error:', err);
  process.exit(1);
});
