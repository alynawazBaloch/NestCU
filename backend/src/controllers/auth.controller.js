const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const OTP = require('../models/OTP');
const BannedEmail = require('../models/BannedEmail');
const AppConfig = require('../models/AppConfig');
const RefreshToken = require('../models/RefreshToken');
const { sendOTP, sendPasswordChangedEmail } = require('../services/email.service');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isValidCOMSATSEmail = (email) => {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  return /^(fa|sp)[0-9]{2}-[a-z]{2,5}-[0-9]{3}@cuiatk\.edu\.pk$/i.test(clean);
};

const getJwtAccessSecret = () =>
  process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'nestcu_dev_access_secret_key';

const getJwtRefreshSecret = () =>
  process.env.JWT_REFRESH_SECRET || 'nestcu_dev_refresh_secret_key';

const generateAccessToken = (userId, tokenVersion = 0) => {
  return jwt.sign({ id: userId, tokenVersion }, getJwtAccessSecret(), { expiresIn: '7d' });
};

const generateRefreshToken = async (userId, tokenVersion = 0) => {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ id: userId, tokenVersion, jti }, getJwtRefreshSecret(), { expiresIn: '60d' });
  const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  await RefreshToken.create({
    userId,
    jti,
    tokenVersion,
    isUsed: false,
    usedAt: null,
    expiresAt
  });
  return token;
};

const isTestOnlyRequest = (req) => {
  return process.env.NODE_ENV === 'test' && req?.headers?.['x-simulate-prod'] !== 'true';
};

/**
 * Dispatches OTP email with a 15s outer timeout guard (above EmailService's 12s
 * timeout + SMTP fallback) so slow/blocked SMTP never stalls registration,
 * resend-otp, or forgot-password responses.
 */
const dispatchOtpEmailSafely = async (email, otpCode, purpose) => {
  if (process.env.NODE_ENV === 'test') {
    return { delivered: true, provider: 'test' };
  }

  let timeoutHandle;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error('OTP email delivery timed out after 15000ms'));
      }, 15000);
    });

    const result = await Promise.race([
      sendOTP(email, otpCode, purpose),
      timeoutPromise,
    ]);

    if (result && result.delivered === false) {
      console.log('[OTP]', email, otpCode);
    }
    return result;
  } catch (emailErr) {
    console.error('[EmailService] send failed:', emailErr?.message || emailErr);
    console.log('[OTP]', email, otpCode);
    return { delivered: false, error: emailErr?.message };
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
};

// GET /api/auth/config
const getAuthConfig = (req, res) => {
  res.status(200).json({
    allowAnyEmail: false
  });
};

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { email, name, password, department, yearOfStudy } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Check email using toggleable COMSATS validation
    if (!isValidCOMSATSEmail(cleanEmail)) {
      return res.status(403).json({ error: 'Only COMSATS Attock campus emails are allowed' });
    }

    if (typeof name !== 'string' || name.trim().length < 3) {
      return res.status(400).json({ error: 'Name must be at least 3 characters long' });
    }

    // Password must be min 8 chars + 1 number
    const passwordRegex = /^(?=.*[0-9]).{8,}$/;
    if (typeof password !== 'string' || !passwordRegex.test(password)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and contain at least one number' });
    }

    if (!department || !yearOfStudy) {
      return res.status(400).json({ error: 'Department and Year of Study are required' });
    }

    // Check if email is in BannedEmail hash collection
    const emailHash = crypto.createHash('sha256').update(cleanEmail).digest('hex');
    const isBannedHash = await BannedEmail.findOne({ emailHash });
    if (isBannedHash) {
      return res.status(403).json({ error: 'This email is banned and cannot re-register.' });
    }

    // Check if user already exists
    const existingUserRaw = await User.collection.findOne({ email: cleanEmail });
    if (existingUserRaw) {
      if (existingUserRaw.status === 'banned') {
        return res.status(403).json({ error: 'This email is banned and cannot re-register.' });
      }
      // If already verified, return 409 conflict
      if (existingUserRaw.verified) {
        return res.status(409).json({ 
          message: 'An account with this email already exists.',
          error: 'An account with this email already exists. Login instead?' 
        });
      }
      // Unverified account squatting protection: allow re-registering!
    }

    // Determine current policy version
    const appConfig = await AppConfig.findOne().sort({ createdAt: -1 });
    const currentPolicyVersion = appConfig?.policyVersion || '1.0.0';

    // Hash password with bcrypt (saltRounds: 12)
    const passwordHash = await bcrypt.hash(password, 12);

    if (existingUserRaw) {
      // Overwrite unverified account details with fresh registration data
      await User.collection.updateOne(
        { _id: existingUserRaw._id },
        {
          $set: {
            name: name.trim(),
            passwordHash,
            department,
            yearOfStudy,
            verified: false,
            consentAcceptedAt: new Date(),
            policyVersion: currentPolicyVersion,
            isDeleted: false,
            isActive: true
          },
          $unset: { password: 1 }
        }
      );
    } else {
      // Create new user (verified strictly defaults to false)
      const newUser = new User({
        email: cleanEmail,
        name: name.trim(),
        passwordHash,
        department,
        yearOfStudy,
        verified: false,
        consentAcceptedAt: new Date(),
        policyVersion: currentPolicyVersion
      });
      await newUser.save();
    }

    // Invalidate any older live registration OTPs for this email
    await OTP.updateMany(
      { email: cleanEmail, purpose: 'registration', isUsed: false },
      { $set: { isUsed: true, isActive: false, isDeleted: true } }
    );

    // Generate secure 6-digit OTP using crypto.randomInt
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    const otpHash = OTP.hashOtp(cleanEmail, 'registration', otpCode);
    OTP.setTestCode(cleanEmail, 'registration', otpCode);

    const newOTP = new OTP({
      email: cleanEmail,
      otpHash,
      purpose: 'registration',
      expiresAt
    });
    await newOTP.save();

    // Send email (never block/abort registration if SMTP is slow or unreachable)
    await dispatchOtpEmailSafely(cleanEmail, otpCode, 'registration');

    res.status(201).json({
      success: true,
      requiresOtp: true,
      message: 'Registration initiated. Verification code sent to your university email.',
      email: cleanEmail,
      ...(isTestOnlyRequest(req) && { testOtp: otpCode })
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        message: 'An account with this email already exists.',
        error: 'An account with this email already exists. Login instead?'
      });
    }
    next(error);
  }
};

// POST /api/auth/verify-otp
const verifyOtp = async (req, res, next) => {
  try {
    const { email, otp, purpose } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!cleanEmail || typeof otp !== 'string' || !purpose) {
      return res.status(400).json({ error: 'Invalid verification details' });
    }

    // Find the latest active OTP record for this email and purpose
    const otpRecord = await OTP.findOne({ email: cleanEmail, purpose }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return res.status(400).json({ error: 'No verification code found for this email' });
    }

    // Check if OTP was already used
    if (otpRecord.isUsed) {
      return res.status(400).json({ error: 'OTP already used' });
    }

    // Check expiry
    if (otpRecord.expiresAt < new Date()) {
      return res.status(410).json({ error: 'OTP expired' });
    }

    // Check wrong attempts limit
    if (otpRecord.attempts >= 5) {
      return res.status(400).json({ error: 'Too many attempts. Request a new code.' });
    }

    // Constant-time matching using HMAC-SHA256 and timingSafeEqual
    const isMatch = otpRecord.verifyCode(otp);
    if (!isMatch) {
      otpRecord.attempts = (otpRecord.attempts || 0) + 1;
      await otpRecord.save();
      const remaining = Math.max(0, 5 - otpRecord.attempts);
      
      if (otpRecord.attempts >= 5) {
        otpRecord.isActive = false;
        otpRecord.isUsed = true;
        await otpRecord.save();
        return res.status(400).json({ error: 'Too many attempts. Request a new code.', attemptsRemaining: 0 });
      }
      return res.status(400).json({ 
        error: `Incorrect code. ${remaining} attempts remaining.`,
        attemptsRemaining: remaining
      });
    }

    if (purpose === 'registration') {
      // OTP is correct for registration - mark used immediately to prevent replay
      otpRecord.isUsed = true;
      otpRecord.isActive = false;
      await otpRecord.save();

      const user = await User.findOne({ email: cleanEmail });
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      user.verified = true;
      await user.save();

      const accessToken = generateAccessToken(user._id, user.tokenVersion || 0);
      const refreshToken = await generateRefreshToken(user._id, user.tokenVersion || 0);

      return res.status(200).json({
        message: 'Email verified successfully',
        accessToken,
        refreshToken,
        user: {
          id: user._id,
          _id: user._id,
          email: user.email,
          name: user.name,
          department: user.department,
          yearOfStudy: user.yearOfStudy,
          role: user.role,
          avatarUrl: user.avatarUrl || ''
        }
      });
    } else if (purpose === 'password_reset') {
      // Keep OTP active until resetPassword consumes it, and issue a 15-minute signed resetToken
      otpRecord.expiresAt = new Date(Math.max(otpRecord.expiresAt.getTime(), Date.now() + 15 * 60 * 1000));
      await otpRecord.save();

      const resetToken = jwt.sign(
        {
          email: cleanEmail,
          purpose: 'password_reset',
          otpId: otpRecord._id.toString()
        },
        getJwtAccessSecret(),
        { expiresIn: '15m' }
      );

      return res.status(200).json({
        message: 'OTP verified successfully. Proceed to reset password.',
        email: cleanEmail,
        otp,
        resetToken
      });
    }

    res.status(400).json({ error: 'Invalid purpose' });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/resend-otp
const resendOtp = async (req, res, next) => {
  try {
    const { email, purpose } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!isValidCOMSATSEmail(cleanEmail)) {
      return res.status(403).json({ error: 'Only COMSATS Attock campus emails are allowed' });
    }

    if (!['registration', 'password_reset'].includes(purpose)) {
      return res.status(400).json({ error: 'Invalid purpose' });
    }

    // 1. Enforce 60-second cooldown
    const recentOTP = await OTP.findOne({ email: cleanEmail, purpose }).sort({ createdAt: -1 });
    if (recentOTP && (Date.now() - new Date(recentOTP.createdAt).getTime() < 60 * 1000)) {
      const retryAfter = Math.ceil((60 * 1000 - (Date.now() - new Date(recentOTP.createdAt).getTime())) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        error: 'Please wait 60 seconds before requesting a new code.',
        retryAfter
      });
    }

    // 2. Enforce daily cap (5 codes per 24 hours per email)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dailyCount = await OTP.countDocuments({ email: cleanEmail, createdAt: { $gte: oneDayAgo } });
    if (dailyCount >= 5) {
      return res.status(429).json({
        error: 'Daily verification code limit reached. Please try again tomorrow.'
      });
    }

    // 3. Invalidate older live OTPs for this email and purpose
    await OTP.updateMany(
      { email: cleanEmail, purpose, isUsed: false },
      { $set: { isUsed: true, isActive: false, isDeleted: true } }
    );

    // 4. Generate new secure 6-digit OTP
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    const otpHash = OTP.hashOtp(cleanEmail, purpose, otpCode);
    OTP.setTestCode(cleanEmail, purpose, otpCode);

    const newOTP = new OTP({
      email: cleanEmail,
      otpHash,
      purpose,
      expiresAt
    });
    await newOTP.save();

    // Send email
    await dispatchOtpEmailSafely(cleanEmail, otpCode, purpose);

    res.status(200).json({
      message: 'A new verification code has been sent.',
      ...(isTestOnlyRequest(req) && { testOtp: otpCode })
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Check against regex first to satisfy constraints and test requirements
    if (!emailRegex.test(cleanEmail)) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const user = await User.findOne({ email: cleanEmail });

    // Enforce uniform failure message and constant-time dummy comparison to prevent email enumeration
    if (!user) {
      await bcrypt.compare(password, '$2b$12$e80MvQ016V8oFj4X56hBFe7O4K2xZ6eL7W1M1d4N9J9xY5b6c7d8e');
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    // Check status first
    if (user.status === 'suspended') {
      if (user.suspendedUntil && user.suspendedUntil < new Date()) {
        user.status = 'active';
        user.suspendedUntil = null;
        await user.save();
      } else {
        return res.status(403).json({ error: 'Account is suspended', reason: 'suspended' });
      }
    }
    if (user.status === 'banned') {
      return res.status(403).json({ error: 'Account is banned', reason: 'banned' });
    }
    if (!user.verified) {
      return res.status(403).json({ error: 'Account is not verified', reason: 'unverified' });
    }

    // Match password against single-source passwordHash
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const accessToken = generateAccessToken(user._id, user.tokenVersion || 0);
    const refreshToken = await generateRefreshToken(user._id, user.tokenVersion || 0);

    res.status(200).json({
      message: 'Login successful',
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        _id: user._id,
        email: user.email,
        name: user.name,
        department: user.department,
        yearOfStudy: user.yearOfStudy,
        role: user.role,
        status: user.status,
        avatarUrl: user.avatarUrl || ''
      }
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/refresh-token
const REFRESH_GRACE_WINDOW_MS = 15 * 1000;

const refreshTokenHandler = async (req, res, next) => {
  try {
    const token = req.body?.token || req.body?.refreshToken;
    if (!token) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    jwt.verify(token, getJwtRefreshSecret(), async (err, decoded) => {
      if (err) {
        return res.status(401).json({ error: 'Invalid or expired refresh token', code: 'INVALID_REFRESH_TOKEN' });
      }

      const user = await User.findById(decoded.id);
      if (!user) {
        return res.status(401).json({ error: 'User not found', code: 'INVALID_REFRESH_TOKEN' });
      }

      if (user.status === 'suspended' || user.status === 'banned') {
        return res.status(403).json({ error: `Account is ${user.status}` });
      }

      // Check token version to revoke refresh tokens on password change or logout-all
      if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== (user.tokenVersion || 0)) {
        return res.status(401).json({ error: 'Refresh token has been revoked', code: 'TOKEN_REVOKED' });
      }

      // Refresh Token Reuse Detection with 15-second grace window for concurrent parallel requests
      if (decoded.jti) {
        const storedToken = await RefreshToken.findOne({ jti: decoded.jti });
        if (storedToken && storedToken.isUsed) {
          const usedTimestamp = storedToken.usedAt
            ? new Date(storedToken.usedAt).getTime()
            : new Date(storedToken.updatedAt || 0).getTime();
          const withinGraceWindow = Date.now() - usedTimestamp <= REFRESH_GRACE_WINDOW_MS;

          if (!withinGraceWindow) {
            // REUSE DETECTED outside grace window! Revoke entire session family
            user.tokenVersion = (user.tokenVersion || 0) + 1;
            await user.save();
            await RefreshToken.deleteMany({ userId: user._id });
            return res.status(401).json({ error: 'Refresh token reuse detected. All sessions revoked.', code: 'TOKEN_REVOKED' });
          }
        } else if (storedToken) {
          storedToken.isUsed = true;
          storedToken.usedAt = new Date();
          await storedToken.save();
        }
      }

      const newAccessToken = generateAccessToken(user._id, user.tokenVersion || 0);
      const newRefreshToken = await generateRefreshToken(user._id, user.tokenVersion || 0);

      res.status(200).json({
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        user: {
          id: user._id,
          _id: user._id,
          email: user.email,
          name: user.name,
          department: user.department,
          yearOfStudy: user.yearOfStudy,
          role: user.role,
          status: user.status,
          avatarUrl: user.avatarUrl || ''
        }
      });
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/logout
const logout = async (req, res, next) => {
  try {
    const token = req.body?.token || req.body?.refreshToken;
    let userId = null;
    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtRefreshSecret());
        userId = decoded?.id;
        if (decoded?.jti) {
          await RefreshToken.deleteOne({ jti: decoded.jti });
        }
      } catch (tokenErr) {}
    }
    if (!userId && req.user?._id) {
      userId = req.user._id;
    }
    if (userId) {
      await User.findByIdAndUpdate(userId, { $set: { expoPushToken: null } });
    }
    res.status(200).json({ message: 'Logged out successfully' });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/logout-all
const logoutAll = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.expoPushToken = null;
    await user.save();

    await RefreshToken.deleteMany({ userId: user._id });

    res.status(200).json({ message: 'Logged out of all devices successfully.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/forgot-password
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!cleanEmail) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const user = await User.findOne({ email: cleanEmail });

    let issuedOtp = false;
    if (user && user.status !== 'banned') {
      // 1. Check 60-second cooldown & daily cap (5 per day) silently to avoid leaking email existence via 429
      const recentOTP = await OTP.findOne({ email: cleanEmail, purpose: 'password_reset' }).sort({ createdAt: -1 });
      const inCooldown = recentOTP && (Date.now() - new Date(recentOTP.createdAt).getTime() < 60 * 1000);

      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const dailyCount = await OTP.countDocuments({ email: cleanEmail, createdAt: { $gte: oneDayAgo } });
      const overDailyCap = dailyCount >= 5;

      if (!inCooldown && !overDailyCap) {
        // 2. Invalidate older live codes for this purpose
        await OTP.updateMany(
          { email: cleanEmail, purpose: 'password_reset', isUsed: false },
          { $set: { isUsed: true, isActive: false, isDeleted: true } }
        );

        // 3. Generate secure 6-digit OTP (upper bound 1000000 is exclusive => 100000..999999)
        const otpCode = crypto.randomInt(100000, 1000000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
        const otpHash = OTP.hashOtp(cleanEmail, 'password_reset', otpCode);
        OTP.setTestCode(cleanEmail, 'password_reset', otpCode);

        const newOTP = new OTP({
          email: cleanEmail,
          otpHash,
          purpose: 'password_reset',
          expiresAt
        });
        await newOTP.save();

        // Send email (never block response if SMTP hangs)
        await dispatchOtpEmailSafely(cleanEmail, otpCode, 'password_reset');
        issuedOtp = true;
      }
    }

    if (!issuedOtp) {
      // Fake timing work so response timing matches the OTP-issued path
      await bcrypt.compare('dummy_timing_salt', '$2b$12$e80MvQ016V8oFj4X56hBFe7O4K2xZ6eL7W1M1d4N9J9xY5b6c7d8e');
    }

    // ALWAYS return the EXACT same 200 payload whether or not user exists (no email enumeration)
    return res.status(200).json({
      message: 'If an account exists for this email, a reset code has been sent.',
      email: cleanEmail
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/verify-reset-otp - alias dedicated to password reset OTP verification
const verifyResetOtp = async (req, res, next) => {
  req.body = { ...(req.body || {}), purpose: 'password_reset', otp: req.body?.otp ?? req.body?.code };
  return verifyOtp(req, res, next);
};

// POST /api/auth/reset-password
const resetPassword = async (req, res, next) => {
  try {
    const { email, otp, code, resetToken, newPassword, password } = req.body;
    const passwordToSet = newPassword !== undefined ? newPassword : password;
    let cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const submittedOtp = otp !== undefined ? otp : code;

    const passwordRegex = /^(?=.*[0-9]).{8,}$/;
    if (typeof passwordToSet !== 'string' || !passwordRegex.test(passwordToSet)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters and contain at least one number',
        message: 'Password must be at least 8 characters and contain at least one number'
      });
    }

    let otpRecord = null;

    if (resetToken && typeof resetToken === 'string') {
      let decoded;
      try {
        decoded = jwt.verify(resetToken, getJwtAccessSecret());
      } catch (tokenErr) {
        return res.status(400).json({
          error: 'Invalid or expired reset code. Please request a new one.',
          message: 'Invalid or expired reset code. Please request a new one.'
        });
      }

      if (!decoded || decoded.purpose !== 'password_reset') {
        return res.status(400).json({
          error: 'Invalid reset token.',
          message: 'Invalid reset token.'
        });
      }

      if (!cleanEmail && decoded.email) {
        cleanEmail = String(decoded.email).trim().toLowerCase();
      }
      if (decoded.email && cleanEmail !== String(decoded.email).trim().toLowerCase()) {
        return res.status(400).json({
          error: 'Reset token does not match email.',
          message: 'Reset token does not match email.'
        });
      }

      otpRecord = decoded.otpId
        ? await OTP.findById(decoded.otpId)
        : await OTP.findOne({ email: cleanEmail, purpose: 'password_reset' }).sort({ createdAt: -1 });

      if (!otpRecord || otpRecord.isUsed || !otpRecord.isActive || otpRecord.isDeleted || otpRecord.expiresAt < new Date()) {
        return res.status(400).json({
          error: 'Invalid or expired reset code. Please request a new one.',
          message: 'Invalid or expired reset code. Please request a new one.'
        });
      }
    } else {
      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return res.status(400).json({
          error: 'Valid email is required',
          message: 'Valid email is required'
        });
      }

      if (!submittedOtp || typeof submittedOtp !== 'string') {
        return res.status(400).json({
          error: 'Verification code is required.',
          message: 'Verification code is required.'
        });
      }

      otpRecord = await OTP.findOne({ email: cleanEmail, purpose: 'password_reset' }).sort({ createdAt: -1 });

      if (!otpRecord || otpRecord.isUsed || !otpRecord.isActive || otpRecord.isDeleted || otpRecord.expiresAt < new Date()) {
        return res.status(400).json({
          error: 'Invalid or expired reset code. Please request a new one.',
          message: 'Invalid or expired reset code. Please request a new one.'
        });
      }

      if (otpRecord.attempts >= 5) {
        return res.status(400).json({
          error: 'Too many attempts. Please request a new reset code.',
          message: 'Too many attempts. Please request a new reset code.'
        });
      }

      const isMatch = otpRecord.verifyCode(submittedOtp.trim());
      if (!isMatch) {
        otpRecord.attempts = (otpRecord.attempts || 0) + 1;
        await otpRecord.save();
        return res.status(400).json({
          error: 'Invalid verification code.',
          message: 'Invalid verification code.'
        });
      }
    }

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(404).json({ error: 'User not found', message: 'User not found' });
    }

    // Hash password once directly into passwordHash (User pre-save hook skips hashing when passwordHash is modified)
    const passwordHash = await bcrypt.hash(passwordToSet, 12);
    user.passwordHash = passwordHash;
    user.password = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // Clear / consume OTP ONLY after the new password has been saved
    otpRecord.isUsed = true;
    otpRecord.isActive = false;
    otpRecord.isDeleted = true;
    await otpRecord.save();

    // Revoke all refresh tokens for this user
    await RefreshToken.deleteMany({ userId: user._id });

    // Send security notification email
    try {
      await sendPasswordChangedEmail(user.email, user.name);
    } catch (e) {}

    res.status(200).json({ message: 'Password reset successful. Please log in with your new password.' });
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/verify-token
const verifyToken = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-passwordHash');
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

// PUT /api/auth/change-password
const changePassword = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password cannot be the same as your current password.' });
    }

    const passwordRegex = /^(?=.*[0-9]).{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      return res.status(400).json({ error: 'New password must be at least 8 characters and contain at least one number.' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Incorrect current password.' });
    }

    // Invalidate other refresh tokens across all sessions/devices
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    const salt = await bcrypt.genSalt(12);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    await user.save();

    await RefreshToken.deleteMany({ userId: user._id });

    // Send security notification email
    try {
      await sendPasswordChangedEmail(user.email, user.name);
    } catch (emailErr) {
      console.warn('Failed to dispatch password changed security email:', emailErr.message);
    }

    // Generate fresh tokens for the current device
    const accessToken = generateAccessToken(user._id, user.tokenVersion);
    const refreshToken = await generateRefreshToken(user._id, user.tokenVersion);

    res.status(200).json({
      message: 'Password changed successfully. All other devices have been logged out.',
      accessToken,
      refreshToken
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAuthConfig,
  register,
  verifyOtp,
  verifyResetOtp,
  resendOtp,
  login,
  refreshToken: refreshTokenHandler,
  logout,
  logoutAll,
  forgotPassword,
  resetPassword,
  verifyToken,
  changePassword
};
