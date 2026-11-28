/**
 * create-admin.js
 * CLI script to create or promote an admin account safely without direct DB edits.
 * Usage:
 *   node scripts/create-admin.js
 *   node scripts/create-admin.js --email=admin@cuiatk.edu.pk --password=SecurePassword123! --name="Campus Admin"
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

require('dotenv').config();
const readline = require('readline');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../src/models/User');

const parseArgs = () => {
  const args = {};
  process.argv.slice(2).forEach(arg => {
    if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      args[key] = value;
    }
  });
  return args;
};

const askQuestion = (query) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise(resolve => rl.question(query, ans => {
    rl.close();
    resolve(ans.trim());
  }));
};

async function main() {
  const args = parseArgs();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('FATAL: MONGODB_URI is required.');
    process.exit(1);
  }

  let email = args.email;
  let password = args.password;
  let name = args.name || 'Campus Admin';

  if (!email) {
    email = await askQuestion('Admin Email: ');
  }
  if (!email || !email.includes('@')) {
    console.error('Invalid email address.');
    process.exit(1);
  }

  if (!password) {
    password = await askQuestion('Admin Password (min 8 chars, 1 number): ');
  }
  if (!password || password.length < 8 || !/\d/.test(password)) {
    console.error('Password must be at least 8 characters and contain at least one number.');
    process.exit(1);
  }

  console.log('Connecting to database...');
  await mongoose.connect(uri);
  console.log(`Connected to: ${mongoose.connection.name}`);

  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 12);

  const updatedUser = await User.findOneAndUpdate(
    { email: cleanEmail },
    {
      name: name.trim(),
      email: cleanEmail,
      passwordHash,
      role: 'admin',
      status: 'active',
      verified: true,
      department: 'BCS',
      yearOfStudy: '4th Year'
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  console.log('\n========================================');
  console.log('✅ Admin Account Configured Successfully!');
  console.log(`   ID    : ${updatedUser._id}`);
  console.log(`   Name  : ${updatedUser.name}`);
  console.log(`   Email : ${updatedUser.email}`);
  console.log(`   Role  : ${updatedUser.role}`);
  console.log(`   Status: ${updatedUser.status}`);
  console.log('========================================\n');

  await mongoose.disconnect();
  process.exit(0);
}

main().catch(err => {
  console.error('Fatal admin creation error:', err);
  process.exit(1);
});
