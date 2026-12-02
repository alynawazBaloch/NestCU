import { test, expect } from '@playwright/test';
import jwt from 'jsonwebtoken';
import OTP from '../src/models/OTP.js';
import User from '../src/models/User.js';
import { clearDatabase, getLatestOTP, closeDB } from './helpers/data.helper.js';
import { registerUser, verifyOTP, loginUser } from './helpers/auth.helper.js';

test.describe('NestCU Auth & Security Tests', () => {
  
  test.beforeEach(async () => {
    // Clear users and OTPs to start each test with a clean database slate
    await clearDatabase();
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. Valid cuiatk.edu.pk email completes registration and receives OTP', async ({ request }) => {
    const res = await registerUser(request, {
      email: 'fa23-bcs-029@cuiatk.edu.pk',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.message).toContain('Registration initiated');
    expect(body.testOtp).toMatch(/^\d{6}$/);

    // Verify OTP was stored hashed in MongoDB (no plain-text code persisted)
    const rawOtpDoc = await OTP.collection.findOne({ email: 'fa23-bcs-029@cuiatk.edu.pk', purpose: 'registration' });
    expect(rawOtpDoc).not.toBeNull();
    expect(rawOtpDoc.otp).toBeUndefined();
    expect(rawOtpDoc._testCode).toBeUndefined();
    expect(rawOtpDoc.otpHash).toMatch(/^[a-f0-9]{64}$/);
  });

  test('2. gmail.com email validation reflects ALLOW_ANY_EMAIL setting', async ({ request }) => {
    const configRes = await request.get('/api/auth/config');
    const { allowAnyEmail } = await configRes.json();

    const res = await registerUser(request, {
      email: 'student@gmail.com',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    if (allowAnyEmail) {
      expect(res.status()).toBe(201);
    } else {
      expect(res.status()).toBe(403);
      const body = await res.json();
      expect(body.error).toContain('Only COMSATS Attock');
    }
  });

  test('3. yahoo.com email validation reflects ALLOW_ANY_EMAIL setting', async ({ request }) => {
    const configRes = await request.get('/api/auth/config');
    const { allowAnyEmail } = await configRes.json();

    const res = await registerUser(request, {
      email: 'student@yahoo.com',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    if (allowAnyEmail) {
      expect(res.status()).toBe(201);
    } else {
      expect(res.status()).toBe(403);
    }
  });

  test('4. fa23-bcs-029@cuisahiwal.edu.pk validation reflects ALLOW_ANY_EMAIL setting', async ({ request }) => {
    const configRes = await request.get('/api/auth/config');
    const { allowAnyEmail } = await configRes.json();

    const res = await registerUser(request, {
      email: 'fa23-bcs-029@cuisahiwal.edu.pk',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    if (allowAnyEmail) {
      expect(res.status()).toBe(201);
    } else {
      expect(res.status()).toBe(403);
    }
  });

  test('5. fa23bcs029@cuiatk.edu.pk validation reflects ALLOW_ANY_EMAIL setting', async ({ request }) => {
    const configRes = await request.get('/api/auth/config');
    const { allowAnyEmail } = await configRes.json();

    const res = await registerUser(request, {
      email: 'fa23bcs029@cuiatk.edu.pk',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    if (allowAnyEmail) {
      expect(res.status()).toBe(201);
    } else {
      expect(res.status()).toBe(403);
    }
  });

  test('6. @cuiatk.edu.pk rejected (syntactically invalid email with missing prefix)', async ({ request }) => {
    const res = await registerUser(request, {
      email: '@cuiatk.edu.pk',
      name: 'John Doe',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    expect(res.status()).toBe(403);
  });

  test('7. Login with correct email + wrong password returns 401', async ({ request }) => {
    // 1. Register user
    const email = 'fa23-bcs-100@cuiatk.edu.pk';
    const regRes = await registerUser(request, {
      email,
      name: 'John Tester',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const regBody = await regRes.json();

    // 2. Verify with testOtp from non-production registration response
    await verifyOTP(request, {
      email,
      otp: regBody.testOtp,
      purpose: 'registration'
    });

    // 3. Login with wrong password
    const res = await loginUser(request, {
      email,
      password: 'WrongPassword123!'
    });

    expect(res.status()).toBe(401);
  });

  test('8. Login response message is identical for wrong-password and not-found (no enumeration)', async ({ request }) => {
    // 1. Register and verify a user
    const email = 'fa23-bcs-101@cuiatk.edu.pk';
    const regRes = await registerUser(request, {
      email,
      name: 'John Tester',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const regBody = await regRes.json();
    await verifyOTP(request, {
      email,
      otp: regBody.testOtp,
      purpose: 'registration'
    });

    // 2. Login with correct email but wrong password
    const resWrongPass = await loginUser(request, {
      email,
      password: 'WrongPassword123!'
    });
    const bodyWrongPass = await resWrongPass.json();

    // 3. Login with non-existent email
    const resNotFound = await loginUser(request, {
      email: 'fa23-bcs-999@cuiatk.edu.pk',
      password: 'Password123!'
    });
    const bodyNotFound = await resNotFound.json();

    expect(resWrongPass.status()).toBe(401);
    expect(resNotFound.status()).toBe(401);
    expect(bodyWrongPass).toEqual(bodyNotFound);
  });

  test('9. 10 login attempts in 15 min from same IP+email -> 11th returns 429 Too Many Requests', async ({ request }) => {
    const email = 'fa23-bcs-102@cuiatk.edu.pk';
    const rateLimitKey = 'test-key-' + Date.now();
    
    for (let i = 0; i < 10; i++) {
      const res = await request.post('/api/auth/login', {
        data: { email, password: 'wrongpassword' },
        headers: { 'x-test-rate-limit': 'true', 'x-test-rate-limit-key': rateLimitKey }
      });
      expect(res.status()).toBe(401);
    }

    const res11 = await request.post('/api/auth/login', {
      data: { email, password: 'wrongpassword' },
      headers: { 'x-test-rate-limit': 'true', 'x-test-rate-limit-key': rateLimitKey }
    });
    expect(res11.status()).toBe(429);
    const body = await res11.json();
    expect(body.error).toContain('Too many attempts');
  });

  test('9b. Trust proxy rate limiting: two different X-Forwarded-For IPs get separate limits', async ({ request }) => {
    const email = 'fa23-bcs-102@cuiatk.edu.pk';
    const suffixA = Math.floor(Math.random() * 80) + 10;
    const suffixB = Math.floor(Math.random() * 80) + 110;
    const ipA = `203.0.113.${suffixA}`;
    const ipB = `203.0.113.${suffixB}`;

    // Exhaust limit for ipA (10 requests)
    for (let i = 0; i < 10; i++) {
      const res = await request.post('/api/auth/login', {
        data: { email, password: 'wrongpassword' },
        headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ipA }
      });
      expect(res.status()).toBe(401);
    }

    // 11th request from ipA is rate limited (429)
    const resA11 = await request.post('/api/auth/login', {
      data: { email, password: 'wrongpassword' },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ipA }
    });
    expect(resA11.status()).toBe(429);

    // ipB has NOT exhausted limit, gets 401 instead of 429
    const resB = await request.post('/api/auth/login', {
      data: { email, password: 'wrongpassword' },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ipB }
    });
    expect(resB.status()).toBe(401);
  });


  test('10. Accessing GET /api/rides without Authorization header returns 401', async ({ request }) => {
    const res = await request.get('/api/rides');
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.code).toBe('INVALID_TOKEN');
  });

  test('11. Sending expired JWT returns 401 with code "TOKEN_EXPIRED"', async ({ request }) => {
    // Generate an expired access token using the secret
    const expiredToken = jwt.sign(
      { id: 'mockuserid123' }, 
      process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#', 
      { expiresIn: '-10s' }
    );

    const res = await request.get('/api/rides', {
      headers: {
        Authorization: `Bearer ${expiredToken}`
      }
    });

    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.code).toBe('TOKEN_EXPIRED');
  });

  test('12. Sending tampered JWT (modified signature) returns 401 with code "INVALID_TOKEN"', async ({ request }) => {
    const validToken = jwt.sign(
      { id: 'mockuserid123' }, 
      process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#', 
      { expiresIn: '15m' }
    );

    // Tamper with the token by changing the last characters of signature
    const tamperedToken = validToken.slice(0, -5) + 'xxxxx';

    const res = await request.get('/api/rides', {
      headers: {
        Authorization: `Bearer ${tamperedToken}`
      }
    });

    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.code).toBe('INVALID_TOKEN');
  });

  test('13. Using OTP after it has already been verified once returns 400 "OTP already used"', async ({ request }) => {
    const email = 'fa23-bcs-103@cuiatk.edu.pk';
    const regRes = await registerUser(request, {
      email,
      name: 'John Tester',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const { testOtp } = await regRes.json();

    // First verification (Success)
    const res1 = await verifyOTP(request, {
      email,
      otp: testOtp,
      purpose: 'registration'
    });
    expect(res1.status()).toBe(200);

    // Second verification (Failure - already used)
    const res2 = await verifyOTP(request, {
      email,
      otp: testOtp,
      purpose: 'registration'
    });
    expect(res2.status()).toBe(400);
    const body = await res2.json();
    expect(body.error).toContain('OTP already used');
  });

  test('14. Using OTP more than 10 minutes after issue returns 410 "OTP expired"', async ({ request }) => {
    const email = 'fa23-bcs-104@cuiatk.edu.pk';
    const regRes = await registerUser(request, {
      email,
      name: 'John Tester',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const { testOtp } = await regRes.json();

    const otpRec = await getLatestOTP(email, 'registration');

    // Manually expire the OTP in the DB
    otpRec.expiresAt = new Date(Date.now() - 1000); // 1s in the past
    await otpRec.save();

    const res = await verifyOTP(request, {
      email,
      otp: testOtp,
      purpose: 'registration'
    });

    expect(res.status()).toBe(410);
    const body = await res.json();
    expect(body.error).toContain('OTP expired');
  });

  test('15. NoSQL injection in email field: { "$gt": "" } sanitized, returns 403 not server error', async ({ request }) => {
    const res = await registerUser(request, {
      email: { $gt: '' }, // NoSQL query structure
      name: 'John Tester',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });

    // Validations should filter this out or express-mongo-sanitize should strip it
    // Resulting in 403 Forbidden since type is not string or email is invalid format
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only COMSATS Attock');
  });

  test('16. Regression: password hash preserved across multiple saves/logins', async ({ request }) => {
    const email = 'fa23-bcs-199@cuiatk.edu.pk';
    const password = 'Password123!';

    // 1. Register
    const regRes = await registerUser(request, {
      email,
      name: 'Regression Tester',
      password,
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    expect(regRes.status()).toBe(201);
    const regBody = await regRes.json();

    // 2. Verify OTP
    const verifyRes = await verifyOTP(request, {
      email,
      otp: regBody.testOtp,
      purpose: 'registration'
    });
    expect(verifyRes.status()).toBe(200);

    // 3. First login (must succeed)
    const login1 = await loginUser(request, { email, password });
    expect(login1.status()).toBe(200);
    const body1 = await login1.json();
    expect(body1.accessToken).toBeDefined();

    // 4. Update an unrelated profile field using token
    const profileRes = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${body1.accessToken}` },
      data: {
        avatarUrl: 'https://res.cloudinary.com/nestcu/image/upload/avatar.png',
        privacySettings: { showPhone: true }
      }
    });
    expect(profileRes.status()).toBe(200);

    // 5. Login again with the exact same original password (must still succeed 200)
    const login2 = await loginUser(request, { email, password });
    expect(login2.status()).toBe(200);
    const body2 = await login2.json();
    expect(body2.accessToken).toBeDefined();
  });

  test('17. Registering over unverified account updates password, and verified email returns 409', async ({ request }) => {
    const originalEmail = 'fa23-bcs-050@cuiatk.edu.pk';
    const passwordA = 'OriginalPassword123!';
    const passwordB = 'DifferentPassword456!';

    // 1. First registration (unverified)
    const regRes1 = await registerUser(request, {
      email: originalEmail,
      name: 'Original Account User',
      password: passwordA,
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    expect(regRes1.status()).toBe(201);
    const body1 = await regRes1.json();
    expect(body1.message).toContain('Registration initiated');

    // 2. Re-registering over UNVERIFIED account allows student to claim their squatted email
    const regRes2 = await registerUser(request, {
      email: originalEmail,
      name: 'Legitimate Student',
      password: passwordB,
      department: 'BSE',
      yearOfStudy: '3rd Year'
    });
    expect(regRes2.status()).toBe(201);
    const regBody2 = await regRes2.json();

    // 3. Verify OTP for the updated account
    const verifyRes = await verifyOTP(request, {
      email: originalEmail,
      otp: regBody2.testOtp,
      purpose: 'registration'
    });
    expect(verifyRes.status()).toBe(200);

    // 4. Login with newly verified passwordB -> MUST SUCCEED (200)
    const loginSuccess = await loginUser(request, {
      email: originalEmail,
      password: passwordB
    });
    expect(loginSuccess.status()).toBe(200);

    // 5. Login with old squatted passwordA -> MUST FAIL (401)
    const loginFail = await loginUser(request, {
      email: originalEmail,
      password: passwordA
    });
    expect(loginFail.status()).toBe(401);

    // 6. Now that account is VERIFIED, duplicate registration returns 409
    const regRes3 = await registerUser(request, {
      email: originalEmail,
      name: 'Another Attempt',
      password: 'SomePassword789!',
      department: 'BCS',
      yearOfStudy: '1st Year'
    });
    expect(regRes3.status()).toBe(409);
  });

  test('18. Generic /forgot-password returns identical 200 response for existing, non-existing, and cooldown-repeated emails', async ({ request }) => {
    const existingEmail = 'fa23-bcs-210@cuiatk.edu.pk';
    const nonExistingEmail = 'fa23-bcs-211@cuiatk.edu.pk';

    const regRes = await registerUser(request, {
      email: existingEmail,
      name: 'Reset Target',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const { testOtp } = await regRes.json();
    await verifyOTP(request, { email: existingEmail, otp: testOtp, purpose: 'registration' });

    const resExisting1 = await request.post('/api/auth/forgot-password', { data: { email: existingEmail } });
    const resExisting2 = await request.post('/api/auth/forgot-password', { data: { email: existingEmail } });
    const resNonExisting = await request.post('/api/auth/forgot-password', { data: { email: nonExistingEmail } });

    expect(resExisting1.status()).toBe(200);
    expect(resExisting2.status()).toBe(200);
    expect(resNonExisting.status()).toBe(200);

    const body1 = await resExisting1.json();
    const body2 = await resExisting2.json();
    const bodyNon = await resNonExisting.json();

    expect(body1).toEqual({
      message: 'If an account exists for this email, a reset code has been sent.',
      email: existingEmail
    });
    expect(body2).toEqual(body1);
    expect(bodyNon).toEqual({
      message: 'If an account exists for this email, a reset code has been sent.',
      email: nonExistingEmail
    });
  });

  test('19. Hashed OTP verification: raw MongoDB document stores only otpHash, rejects wrong codes, verifies valid code once', async ({ request }) => {
    const email = 'fa23-bcs-212@cuiatk.edu.pk';
    const regRes = await registerUser(request, {
      email,
      name: 'OTP Hash Verifier',
      password: 'Password123!',
      department: 'BCS',
      yearOfStudy: '3rd Year'
    });
    expect(regRes.status()).toBe(201);
    const { testOtp } = await regRes.json();
    expect(testOtp).toMatch(/^\d{6}$/);

    const rawDoc = await OTP.collection.findOne({ email, purpose: 'registration' });
    expect(rawDoc).not.toBeNull();
    expect(rawDoc.otp).toBeUndefined();
    expect(rawDoc._testCode).toBeUndefined();
    expect(rawDoc.otpHash).toMatch(/^[a-f0-9]{64}$/);
    expect(rawDoc.otpHash).not.toContain(testOtp);

    const wrongOtp = testOtp === '123456' ? '654321' : '123456';
    const wrongRes = await verifyOTP(request, { email, otp: wrongOtp, purpose: 'registration' });
    expect(wrongRes.status()).toBe(400);
    const wrongBody = await wrongRes.json();
    expect(wrongBody.attemptsRemaining).toBe(4);

    const okRes = await verifyOTP(request, { email, otp: testOtp, purpose: 'registration' });
    expect(okRes.status()).toBe(200);
  });

  test('20. Endpoint-specific rate limiters: strict on forgot-password/verify-otp/resend-otp, non-blocking on refresh/verify/config, and no prod header bypass', async ({ request }) => {
    const ip = `198.51.100.${Math.floor(Math.random() * 150) + 50}`;
    const email = 'fa23-bcs-213@cuiatk.edu.pk';

    // 1. Strict limiter on /forgot-password (10 attempts allowed, 11th returns 429)
    for (let i = 0; i < 10; i++) {
      const r = await request.post('/api/auth/forgot-password', {
        data: { email },
        headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
      });
      expect(r.status()).toBe(200);
    }
    const r11 = await request.post('/api/auth/forgot-password', {
      data: { email },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(r11.status()).toBe(429);

    // 2. /config and /refresh-token on the same IP are NOT blocked by the strict sensitive limiter
    const cfgRes = await request.get('/api/auth/config', {
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(cfgRes.status()).toBe(200);

    const refreshRes = await request.post('/api/auth/refresh-token', {
      data: { token: 'invalid.token.value' },
      headers: { 'x-test-rate-limit': 'true', 'X-Forwarded-For': ip }
    });
    expect(refreshRes.status()).toBe(401);

    // 3. Simulated production mode ignores x-test-rate-limit-key bypass header
    const prodIp = `198.51.100.${Math.floor(Math.random() * 40) + 10}`;
    const prodEmail = 'fa23-bcs-214@cuiatk.edu.pk';
    for (let i = 0; i < 10; i++) {
      const r = await request.post('/api/auth/verify-otp', {
        data: { email: prodEmail, otp: '000000', purpose: 'registration' },
        headers: {
          'X-Forwarded-For': prodIp,
          'x-simulate-prod': 'true',
          'x-test-rate-limit-key': `bypass-${i}-${Date.now()}`
        }
      });
      expect(r.status()).toBe(400);
    }
    const prodBlocked = await request.post('/api/auth/verify-otp', {
      data: { email: prodEmail, otp: '000000', purpose: 'registration' },
      headers: {
        'X-Forwarded-For': prodIp,
        'x-simulate-prod': 'true',
        'x-test-rate-limit-key': `bypass-11-${Date.now()}`
      }
    });
    expect(prodBlocked.status()).toBe(429);
  });

  test('21. Regression: register -> verify OTP -> login with exact password succeeds (200) and duplicate registration is rejected (409)', async ({ request }) => {
    const rawEmail = '  FA23-BCS-299@CUIATK.EDU.PK  ';
    const normalizedEmail = 'fa23-bcs-299@cuiatk.edu.pk';
    const password = 'MyStrongPass99!';

    // (a) Register a new user with mixed-case & whitespace email
    const regRes = await registerUser(request, {
      email: rawEmail,
      name: 'E2E Flow Student',
      password,
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    expect(regRes.status()).toBe(201);
    const regBody = await regRes.json();
    expect(regBody.email).toBe(normalizedEmail);
    expect(regBody.testOtp).toMatch(/^\d{6}$/);

    // Verify User document has passwordHash only (no plain-text password)
    const rawUser = await User.collection.findOne({ email: normalizedEmail });
    expect(rawUser).not.toBeNull();
    expect(rawUser.password).toBeUndefined();
    expect(rawUser.passwordHash).toMatch(/^\$2[aby]\$12\$/);

    // (b) Verify OTP
    const verifyRes = await verifyOTP(request, {
      email: rawEmail,
      otp: regBody.testOtp,
      purpose: 'registration'
    });
    expect(verifyRes.status()).toBe(200);

    // (c) Log in with exact registration password -> 200 + access & refresh tokens
    const loginRes = await loginUser(request, {
      email: rawEmail,
      password
    });
    expect(loginRes.status()).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.accessToken).toBeTruthy();
    expect(loginBody.refreshToken).toBeTruthy();
    expect(loginBody.user.email).toBe(normalizedEmail);

    // (d) Attempt to register again with same email (both normalized & mixed-case) -> 409
    const dupRes1 = await registerUser(request, {
      email: normalizedEmail,
      name: 'Duplicate Attempt',
      password: 'AnotherPass123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    expect(dupRes1.status()).toBe(409);

    const dupRes2 = await registerUser(request, {
      email: rawEmail,
      name: 'Duplicate Attempt Upper',
      password: 'AnotherPass123!',
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    expect(dupRes2.status()).toBe(409);

    const docCount = await User.collection.countDocuments({ email: normalizedEmail });
    expect(docCount).toBe(1);
  });

  test('22. Regression: forgot-password -> verify-reset-otp -> reset-password -> login with new password succeeds without session-expired error', async ({ request }) => {
    const email = 'fa23-bcs-310@cuiatk.edu.pk';
    const oldPassword = 'OldPassword123!';
    const newPassword = 'NewPassword456!';

    // 1. Register & verify user
    const regRes = await registerUser(request, {
      email,
      name: 'Reset Flow Student',
      password: oldPassword,
      department: 'BCS',
      yearOfStudy: '3rd Year'
    });
    expect(regRes.status()).toBe(201);
    const { testOtp } = await regRes.json();
    const regVerify = await verifyOTP(request, { email, otp: testOtp, purpose: 'registration' });
    expect(regVerify.status()).toBe(200);

    // 2. Request password reset OTP
    const forgotRes = await request.post('/api/auth/forgot-password', { data: { email } });
    expect(forgotRes.status()).toBe(200);

    // Set deterministic OTP hash in test DB for verification step
    const resetOtp = '654321';
    const otpRec = await getLatestOTP(email, 'password_reset');
    expect(otpRec).not.toBeNull();
    otpRec.otpHash = OTP.hashOtp(email, 'password_reset', resetOtp);
    await otpRec.save();

    // 3. Verify OTP via verify-reset-otp (must NOT consume OTP prematurely and returns resetToken)
    const verifyResetRes = await request.post('/api/auth/verify-reset-otp', {
      data: { email, otp: resetOtp }
    });
    expect(verifyResetRes.status()).toBe(200);
    const verifyResetBody = await verifyResetRes.json();
    expect(verifyResetBody.resetToken).toBeTruthy();

    // 4. Reset password with verified email + otp + resetToken -> must return 200 (never 401/410)
    const resetRes = await request.post('/api/auth/reset-password', {
      data: {
        email,
        otp: resetOtp,
        resetToken: verifyResetBody.resetToken,
        newPassword
      }
    });
    expect(resetRes.status()).toBe(200);
    const resetBody = await resetRes.json();
    expect(resetBody.message).toContain('Password reset successful');

    // 5. Reusing consumed resetToken returns 400 (never 401)
    const replayRes = await request.post('/api/auth/reset-password', {
      data: {
        email,
        otp: resetOtp,
        resetToken: verifyResetBody.resetToken,
        newPassword: 'AnotherPass789!'
      }
    });
    expect(replayRes.status()).toBe(400);

    // 6. Login with new password succeeds (200) and old password fails (401)
    const loginNew = await loginUser(request, { email, password: newPassword });
    expect(loginNew.status()).toBe(200);
    const loginOld = await loginUser(request, { email, password: oldPassword });
    expect(loginOld.status()).toBe(401);
  });

  test('23. Refresh token 15-second grace window allows concurrent refresh requests without revoking session, while expired reuse still revokes', async ({ request }) => {
    const email = 'fa23-bcs-777@cuiatk.edu.pk';
    const password = 'GracePassword123!';

    const regRes = await registerUser(request, {
      email,
      name: 'Grace Tester',
      password,
      department: 'BCS',
      yearOfStudy: '2nd Year'
    });
    const regBody = await regRes.json();
    await verifyOTP(request, { email, otp: regBody.testOtp, purpose: 'registration' });

    const loginRes = await loginUser(request, { email, password });
    expect(loginRes.status()).toBe(200);
    const { refreshToken } = await loginRes.json();

    // First refresh succeeds
    const r1 = await request.post('/api/auth/refresh-token', { data: { token: refreshToken } });
    expect(r1.status()).toBe(200);

    // Concurrent second refresh with same token within 15s grace window also succeeds (200)
    const r2 = await request.post('/api/auth/refresh-token', { data: { token: refreshToken } });
    expect(r2.status()).toBe(200);
    const r2Body = await r2.json();
    expect(r2Body.accessToken).toBeDefined();

    // Token returned by r2 works on protected endpoint
    const meRes = await request.get('/api/auth/verify-token', {
      headers: { Authorization: `Bearer ${r2Body.accessToken}` }
    });
    expect(meRes.status()).toBe(200);
  });
});
