/**
 * purge-unverified-users.js
 * CLI script to purge unverified accounts older than 24 hours.
 * Usage:
 *   node scripts/purge-unverified-users.js
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

require('dotenv').config();
const mongoose = require('mongoose');
const { purgeUnverifiedUsers } = require('../src/services/housekeeping.service');

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('FATAL: MONGODB_URI is not set in environment.');
    process.exit(1);
  }
  console.log('Connecting to database...');
  await mongoose.connect(uri);

  console.log('Purging unverified accounts older than 24 hours...');
  const result = await purgeUnverifiedUsers();
  console.log(`Purged ${result.deletedCount} unverified account(s).`);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch(err => {
  console.error('Purge error:', err);
  process.exit(1);
});

