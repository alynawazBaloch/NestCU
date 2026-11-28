process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.test'), override: true });

const { test, expect } = require('@playwright/test');
const mongoose = require('mongoose');
const { clearDatabase, connectDB, closeDB } = require('./helpers/data.helper');

test.describe('Database Security & Wipe Guard Suite', () => {
  test.afterAll(async () => {
    await closeDB();
  });

  test('1. ❌ clearDatabase() throws SECURITY VIOLATION when connected to a database not ending with _test', async () => {
    await connectDB();

    // Temporarily mock connection.name to a non-test production database name
    const originalName = mongoose.connection.name;
    try {
      Object.defineProperty(mongoose.connection, 'name', {
        value: 'nestcu',
        configurable: true
      });

      // Calling clearDatabase() MUST throw and refuse to run
      await expect(clearDatabase()).rejects.toThrow(/SECURITY VIOLATION.*Target database name MUST end with "_test"/);
    } finally {
      Object.defineProperty(mongoose.connection, 'name', {
        value: originalName,
        configurable: true
      });
    }
  });

  test('2. ❌ clearDatabase() throws SECURITY VIOLATION when NODE_ENV is production', async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      await expect(clearDatabase()).rejects.toThrow(/SECURITY VIOLATION.*NODE_ENV=production/);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  test('3. ✅ clearDatabase() runs safely when connected to a database ending with _test', async () => {
    await connectDB();
    expect(mongoose.connection.name).toMatch(/_test$/);
    await expect(clearDatabase()).resolves.toBeUndefined();
  });
});

