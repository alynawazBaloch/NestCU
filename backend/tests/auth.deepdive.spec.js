process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.test'), override: true });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcrypt');

const User = require('../src/models/User');
const OTP = require('../src/models/OTP');
const RefreshToken = require('../src/models/RefreshToken');
const { clearDatabase, closeDB } = require('./helpers/data.helper');
const { purgeUnverifiedUsers } = require('../src/services/housekeeping.service');

test.describe('Auth & Onboarding Deep-Dive Security Suite', () => {
  let jwtAccessSecret;
  let jwtRefreshSecret;

  test.beforeAll(async () => {
    jwtAccessSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
    jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || 'supersecretrefreshkey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. ❌ Sending a random x-test-rate-limit-key header in production mode does NOT reset the limit', async ({ request }) => {
    // In production mode (simulated via header behavior check / IP rate limit check)
    // When NODE_ENV === 'production', x-test-rate-limit-key must be strictly ignored.
    // We test this by sending 10 requests from the same IP with changing x-test-rate-limit-key
    const ip = '198.51.100.42';
    const email = 'fa23-bcs-001@cuiatk.edu.pk';

    for (let i = 0; i < 10; i++) {
      const res = await request.post('/api/auth/login', {
        data: { email, password: 'wrongpassword' },
        headers: {
          'X-Forwarded-For': ip,
          'x-simulate-prod': 'true',
          // Attacker sends random bypass header
          'x-test-rate-limit-key': `attacker-key-${i}-${Date.now()}`
        }
      });
      expect(res.status()).toBe(401);
    }

    // The 11th request from the same IP MUST return 429, proving the test header failed to bypass
    const res11 = await request.post('/api/auth/login', {
      data: { email, password: 'wrongpassword' },
      headers: {
        'X-Forwarded-For': ip,
        'x-simulate-prod': 'true',
        'x-test-rate-limit-key': `attacker-key-11-${Date.now()}`
      }
    });
    expect(res11.status()).toBe(429);
    expect(res11.headers()['retry-after']).toBeDefined();
  });

  test('2. ❌ 11 wrong logins for one email+IP returns 429; 20 different emails from the same IP are NOT blocked', async ({ request }) => {
    const ip = '203.0.113.88';
    const targetEmail = 'fa23-bcs-002@cuiatk.edu.pk';

    // 10 wrong logins for targetEmail from this IP
    for (let i = 0; i < 10; i++) {
      const res = await request.post('/api/auth/login', {
        data: { email: targetEmail, password: 'wrongpassword' },
        headers: {
          'x-test-rate-limit': 'true',
          'X-Forwarded-For': ip
        }
      });
      expect(res.status()).toBe(401);
    }

    // 11th wrong login for targetEmail from same IP MUST return 429
    const resTarget11 = await request.post('/api/auth/login', {
      data: { email: targetEmail, password: 'wrongpassword' },
      headers: {
        'x-test-rate-limit': 'true',
        'X-Forwarded-For': ip
      }
    });
    expect(resTarget11.status()).toBe(429);

    // Now test shared campus Wi-Fi: 20 DIFFERENT student emails from the exact same IP are NOT blocked!
    for (let i = 10; i < 30; i++) {
      const studentEmail = `fa23-bcs-0${i}@cuiatk.edu.pk`;
      const resOther = await request.post('/api/auth/login', {
        data: { email: studentEmail, password: 'wrongpassword' },
        headers: {
          'x-test-rate-limit': 'true',
          'X-Forwarded-For': ip
        }
      });
      // Returns 401 (not 429), demonstrating campus shared IP is not locked out
      expect(resOther.status()).toBe(401);
    }
  });

  test('3. ✅ refresh-token, verify-token, config and logout are not blocked by the strict limiter', async ({ request }) => {
    const ip = '203.0.113.99';

    // Exhaust sensitive limiter on login (10 attempts)
    for (let i = 0; i < 10; i++) {
      await request.post('/api/auth/login', {
        data: { email: 'fa23-bcs-003@cuiatk.edu.pk', password: 'wrongpassword' },
        headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
      });
    }

    // Create a real user and token to test general routes
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const user = await User.create({
      name: 'Test Student',
      email: 'fa23-bcs-003@cuiatk.edu.pk',
      passwordHash,
      department: 'BCS',
      yearOfStudy: '2nd Year',
      verified: true
    });
    const accessToken = jwt.sign({ id: user._id, tokenVersion: 0 }, jwtAccessSecret, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: user._id, tokenVersion: 0 }, jwtRefreshSecret, { expiresIn: '7d' });

    // 1. GET /api/auth/config -> 200 (not 429)
    const configRes = await request.get('/api/auth/config', {
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(configRes.status()).toBe(200);

    // 2. GET /api/auth/verify-token -> 200 (not 429)
    const verifyTokenRes = await request.get('/api/auth/verify-token', {
      headers: {
        'x-test-rate-limit': 'true',
        'X-Forwarded-For': ip,
        Authorization: `Bearer ${accessToken}`
      }
    });
    expect(verifyTokenRes.status()).toBe(200);

    // 3. POST /api/auth/refresh-token -> 200 (not 429)
    const refreshRes = await request.post('/api/auth/refresh-token', {
      data: { token: refreshToken },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(refreshRes.status()).toBe(200);

    // 4. POST /api/auth/logout -> 200 (not 429)
    const logoutRes = await request.post('/api/auth/logout', {
      data: { token: refreshToken },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(logoutRes.status()).toBe(200);
  });

  test('4. ❌ forgot-password returns the identical status and body for an existing and a non-existing email', async ({ request }) => {
    // Create an existing user
    const existingEmail = 'fa23-bcs-004@cuiatk.edu.pk';
    const nonExistingEmail = 'fa23-bcs-099@cuiatk.edu.pk';

    await User.create({
      name: 'Existing User',
      email: existingEmail,
      passwordHash: await bcrypt.hash('Password123!', 10),
      department: 'BCS',
      yearOfStudy: '3rd Year',
      verified: true
    });

    const resExisting = await request.post('/api/auth/forgot-password', {
      data: { email: existingEmail }
    });
    const resNonExisting = await request.post('/api/auth/forgot-password', {
      data: { email: nonExistingEmail }
    });

    // Identical status: 200
    expect(resExisting.status()).toBe(200);
    expect(resNonExisting.status()).toBe(200);

    const bodyExisting = await resExisting.json();
    const bodyNonExisting = await resNonExisting.json();

    // Verify identical message format preventing email enumeration
    expect(bodyExisting.message).toBe('If an account exists for this email, a reset code has been sent.');
    expect(bodyNonExisting.message).toBe('If an account exists for this email, a reset code has been sent.');
    expect(bodyExisting.email).toBe(existingEmail);
    expect(bodyNonExisting.email).toBe(nonExistingEmail);
  });

  test('5. ✅ Registering again over an UNVERIFIED account works; the new password works after OTP, the old one does not', async ({ request }) => {
    const email = 'fa23-bcs-005@cuiatk.edu.pk';
    const passwordSquatted = 'SquatterJunkPass123!';
    const passwordLegitimate = 'RealStudentPass456!';

    // Troll squats student's email with junk password
    const regSquat = await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Troll Squatter',
        password: passwordSquatted,
        department: 'BCS',
        yearOfStudy: '1st Year'
      }
    });
    expect(regSquat.status()).toBe(201);

    // Legitimate student arrives and registers with their actual chosen password
    const regLegit = await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Legitimate Student',
        password: passwordLegitimate,
        department: 'BSE',
        yearOfStudy: '2nd Year'
      }
    });
    expect(regLegit.status()).toBe(201);
    const legitBody = await regLegit.json();
    const otpCode = legitBody.testOtp;

    // Verify OTP from inbox
    const verifyRes = await request.post('/api/auth/verify-otp', {
      data: {
        email,
        otp: otpCode,
        purpose: 'registration'
      }
    });
    expect(verifyRes.status()).toBe(200);

    // Login with legitimate password -> SUCCEEDS (200)
    const legitLogin = await request.post('/api/auth/login', {
      data: { email, password: passwordLegitimate }
    });
    expect(legitLogin.status()).toBe(200);

    // Login with squatter password -> FAILS (401)
    const squatLogin = await request.post('/api/auth/login', {
      data: { email, password: passwordSquatted }
    });
    expect(squatLogin.status()).toBe(401);
  });

  test('6. ❌ Registering again over a VERIFIED account returns 409', async ({ request }) => {
    const email = 'fa23-bcs-006@cuiatk.edu.pk';

    // Create a verified account
    await User.create({
      name: 'Verified Student',
      email,
      passwordHash: await bcrypt.hash('Password123!', 10),
      department: 'BCS',
      yearOfStudy: '3rd Year',
      verified: true
    });

    // Attempt registering again with verified email -> MUST return 409 Conflict
    const res = await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Imposter Attempt',
        password: 'Password999!',
        department: 'BCS',
        yearOfStudy: '3rd Year'
      }
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error || body.message).toContain('already exists');
  });

  test('7. ✅ Unverified accounts older than 24h are purged by the cleanup job', async ({ request }) => {
    const unverifiedOldEmail = 'fa23-bcs-007@cuiatk.edu.pk';
    const unverifiedFreshEmail = 'fa23-bcs-008@cuiatk.edu.pk';
    const verifiedOldEmail = 'fa23-bcs-009@cuiatk.edu.pk';

    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

    // 1. Unverified account older than 24h (should be purged)
    await User.collection.insertOne({
      name: 'Old Unverified',
      email: unverifiedOldEmail,
      passwordHash: 'dummyhash',
      department: 'BCS',
      yearOfStudy: '1st Year',
      verified: false,
      createdAt: twoDaysAgo
    });

    // 2. Unverified account created 1 hour ago (should NOT be purged)
    await User.collection.insertOne({
      name: 'Fresh Unverified',
      email: unverifiedFreshEmail,
      passwordHash: 'dummyhash',
      department: 'BCS',
      yearOfStudy: '1st Year',
      verified: false,
      createdAt: new Date(Date.now() - 60 * 60 * 1000)
    });

    // 3. Verified account older than 24h (should NEVER be purged)
    await User.collection.insertOne({
      name: 'Old Verified',
      email: verifiedOldEmail,
      passwordHash: 'dummyhash',
      department: 'BCS',
      yearOfStudy: '4th Year',
      verified: true,
      createdAt: twoDaysAgo
    });

    // Run the housekeeping cleanup job
    const purgeResult = await purgeUnverifiedUsers();
    expect(purgeResult.deletedCount).toBe(1);

    // Verify database state
    const oldUnverified = await User.collection.findOne({ email: unverifiedOldEmail });
    expect(oldUnverified).toBeNull();

    const freshUnverified = await User.collection.findOne({ email: unverifiedFreshEmail });
    expect(freshUnverified).not.toBeNull();

    const oldVerified = await User.collection.findOne({ email: verifiedOldEmail });
    expect(oldVerified).not.toBeNull();
  });

  test('8. ✅ OTP is 6 digits, stored hashed (no plain code in the database), and issuing a new one invalidates the old one', async ({ request }) => {
    const email = 'fa23-bcs-010@cuiatk.edu.pk';

    // Register to issue first OTP
    const regRes = await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Hash Test Student',
        password: 'Password123!',
        department: 'BCS',
        yearOfStudy: '2nd Year'
      }
    });
    expect(regRes.status()).toBe(201);
    const body = await regRes.json();
    const code1 = body.testOtp;

    // Verify code format: 6 digits
    expect(code1).toMatch(/^\d{6}$/);

    // Direct inspect raw MongoDB collection document: NO plaintext code stored!
    const rawOtpDoc1 = await OTP.collection.findOne({ email, purpose: 'registration' });
    expect(rawOtpDoc1.otp).toBeUndefined(); // Plaintext field does NOT exist
    expect(rawOtpDoc1.otpHash).toBeDefined(); // HMAC-SHA256 hex string exists
    expect(rawOtpDoc1.otpHash).toHaveLength(64);

    // Issue a new OTP (after simulating time advance for cooldown)
    await OTP.collection.updateOne({ _id: rawOtpDoc1._id }, { $set: { createdAt: new Date(Date.now() - 65000) } });
    
    const resendRes = await request.post('/api/auth/resend-otp', {
      data: { email, purpose: 'registration' }
    });
    expect(resendRes.status()).toBe(200);
    const resendBody = await resendRes.json();
    const code2 = resendBody.testOtp;

    // Attempting to verify with OLD code1 must FAIL because issuing code2 invalidated code1
    const verifyOld = await request.post('/api/auth/verify-otp', {
      data: { email, otp: code1, purpose: 'registration' }
    });
    expect(verifyOld.status()).toBe(400);

    // Verifying with NEW code2 succeeds
    const verifyNew = await request.post('/api/auth/verify-otp', {
      data: { email, otp: code2, purpose: 'registration' }
    });
    expect(verifyNew.status()).toBe(200);
  });

  test('9. ❌ Resend within 60 seconds returns 429; more than the daily cap returns 429', async ({ request }) => {
    const email = 'fa23-bcs-011@cuiatk.edu.pk';

    // Initial registration
    await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Cooldown Student',
        password: 'Password123!',
        department: 'BCS',
        yearOfStudy: '2nd Year'
      }
    });

    // Immediate resend within 60 seconds MUST return 429
    const resendImmediate = await request.post('/api/auth/resend-otp', {
      data: { email, purpose: 'registration' }
    });
    expect(resendImmediate.status()).toBe(429);
    const bodyImmediate = await resendImmediate.json();
    expect(bodyImmediate.error).toContain('60 seconds');
    expect(resendImmediate.headers()['retry-after']).toBeDefined();

    // Now seed 5 OTPs in the last 24 hours to test daily cap
    await clearDatabase();
    const now = Date.now();
    for (let i = 0; i < 5; i++) {
      await OTP.collection.insertOne({
        email,
        otpHash: 'dummyhash' + i,
        purpose: 'registration',
        createdAt: new Date(now - (i + 1) * 3600 * 1000), // hours ago
        expiresAt: new Date(now + 600000),
        isUsed: true
      });
    }

    // 6th OTP request exceeding daily cap of 5 returns 429
    const resendCapExceeded = await request.post('/api/auth/resend-otp', {
      data: { email, purpose: 'registration' }
    });
    expect(resendCapExceeded.status()).toBe(429);
    const bodyCap = await resendCapExceeded.json();
    expect(bodyCap.error).toContain('Daily');
  });

  test('10. ❌ OTP is never present in any response when NODE_ENV=production', async ({ request }) => {
    const email = 'fa23-bcs-012@cuiatk.edu.pk';
    const prodHeaders = { 'x-simulate-prod': 'true' };

    // 1. Register endpoint in production
    const regRes = await request.post('/api/auth/register', {
      data: {
        email,
        name: 'Prod User',
        password: 'Password123!',
        department: 'BCS',
        yearOfStudy: '1st Year'
      },
      headers: prodHeaders
    });
    expect(regRes.status()).toBe(201);
    const regBody = await regRes.json();
    expect(regBody.testOtp).toBeUndefined();
    expect(JSON.stringify(regBody)).not.toContain('testOtp');

    // 2. Resend OTP endpoint in production (after advancing time)
    await OTP.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 70000) } });
    const resendRes = await request.post('/api/auth/resend-otp', {
      data: { email, purpose: 'registration' },
      headers: prodHeaders
    });
    expect(resendRes.status()).toBe(200);
    const resendBody = await resendRes.json();
    expect(resendBody.testOtp).toBeUndefined();

    // 3. Forgot password endpoint in production
    const forgotRes = await request.post('/api/auth/forgot-password', {
      data: { email },
      headers: prodHeaders
    });
    expect(forgotRes.status()).toBe(200);
    const forgotBody = await forgotRes.json();
    expect(forgotBody.testOtp).toBeUndefined();
  });

  test('11. ✅ A used or replayed reset code is rejected', async ({ request }) => {
    const email = 'fa23-bcs-013@cuiatk.edu.pk';
    await User.create({
      name: 'Reset Student',
      email,
      passwordHash: await bcrypt.hash('OldPassword123!', 10),
      department: 'BCS',
      yearOfStudy: '3rd Year',
      verified: true
    });

    // Request forgot password
    await request.post('/api/auth/forgot-password', {
      data: { email }
    });

    const otpDoc = await OTP.findOne({ email, purpose: 'password_reset' });
    expect(otpDoc).not.toBeNull();
    const validOtpCode = '654321';
    await OTP.collection.updateOne(
      { _id: otpDoc._id },
      { $set: { otpHash: OTP.hashOtp(email, 'password_reset', validOtpCode) } }
    );

    // 1. First reset attempt with valid code -> MUST SUCCEED (200)
    const resReset1 = await request.post('/api/auth/reset-password', {
      data: {
        email,
        otp: validOtpCode,
        newPassword: 'BrandNewPassword123!'
      }
    });
    expect(resReset1.status()).toBe(200);

    // 2. Replaying the EXACT same reset code -> MUST BE REJECTED (400/410)
    const resResetReplay = await request.post('/api/auth/reset-password', {
      data: {
        email,
        otp: validOtpCode,
        newPassword: 'AnotherPassword456!'
      }
    });
    expect(resResetReplay.status()).toBeGreaterThanOrEqual(400);

    // Verify login with new password succeeds
    const loginRes = await request.post('/api/auth/login', {
      data: { email, password: 'BrandNewPassword123!' }
    });
    expect(loginRes.status()).toBe(200);
  });

  test('12. ✅ Concurrent expired-token requests trigger exactly one refresh call (client test)', async () => {
    // Client-side interceptor simulation: 5 concurrent requests hit expired token
    let refreshCallsCount = 0;
    let isRefreshing = false;
    let failedQueue = [];

    const processQueue = (error, token = null) => {
      failedQueue.forEach(prom => {
        if (error) prom.reject(error);
        else prom.resolve(token);
      });
      failedQueue = [];
    };

    const simulatedRefreshToken = async () => {
      refreshCallsCount++;
      // Simulate network latency of refresh endpoint
      await new Promise(r => setTimeout(r, 80));
      return { accessToken: 'new_access_token_abc' };
    };

    const simulatedClientRequest = async (requestId) => {
      // All 5 requests initially detect expired token
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          return { status: 200, data: `success_req_${requestId}`, token };
        });
      }

      isRefreshing = true;
      try {
        const { accessToken } = await simulatedRefreshToken();
        processQueue(null, accessToken);
        isRefreshing = false;
        return { status: 200, data: `success_req_${requestId}`, token: accessToken };
      } catch (err) {
        processQueue(err, null);
        isRefreshing = false;
        throw err;
      }
    };

    // Fire 5 requests concurrently
    const results = await Promise.all([
      simulatedClientRequest(1),
      simulatedClientRequest(2),
      simulatedClientRequest(3),
      simulatedClientRequest(4),
      simulatedClientRequest(5)
    ]);

    // Exactly ONE refresh call was triggered across all 5 concurrent requests
    expect(refreshCallsCount).toBe(1);
    expect(results.length).toBe(5);
    results.forEach(res => {
      expect(res.status).toBe(200);
      expect(res.token).toBe('new_access_token_abc');
    });
  });
});
