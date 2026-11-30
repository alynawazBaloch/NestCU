const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  getAuthConfig,
  register,
  verifyOtp,
  verifyResetOtp,
  resendOtp,
  login,
  refreshToken,
  logout,
  forgotPassword,
  resetPassword,
  verifyToken,
  changePassword,
  logoutAll
} = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');

const router = express.Router();

// Helper to reliably extract normalized email from request body
const getNormalizedEmail = (req) => {
  if (req.body && typeof req.body.email === 'string') {
    return req.body.email.trim().toLowerCase();
  }
  return '';
};

// Helper to determine client IP or test override
// CRITICAL: x-test-rate-limit-key is ONLY honored when NODE_ENV === 'test' and NOT simulating production.
// In production or any other environment, it is strictly ignored to prevent bypass attacks.
const getEffectiveIpKey = (req) => {
  if (process.env.NODE_ENV === 'production') {
    return req.ip || req.connection?.remoteAddress || '127.0.0.1';
  }
  const isSimProd = process.env.NODE_ENV === 'test' && req.headers['x-simulate-prod'] === 'true';
  if (!isSimProd && process.env.NODE_ENV === 'test' && req.headers['x-test-rate-limit-key']) {
    return String(req.headers['x-test-rate-limit-key']);
  }
  return req.ip || req.connection?.remoteAddress || '127.0.0.1';
};

// Rate limit skip logic:
// In production: NEVER skip
// In test: skip unless explicitly enabled via x-test-rate-limit or simulating production
// In dev: active by default
const shouldSkipRateLimit = (req) => {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  if (req.headers['x-simulate-prod'] === 'true') {
    return false;
  }
  if (process.env.NODE_ENV === 'test') {
    return !req.headers['x-test-rate-limit'];
  }
  return false;
};

const createRateLimitHandler = (message) => (req, res, next, options) => {
  const retryAfter = Math.max(1, Math.ceil(options.windowMs / 1000));
  res.setHeader('Retry-After', retryAfter);
  return res.status(429).json({
    error: message,
    retryAfter
  });
};

// 1. Endpoint-specific limiters for non-sensitive auth routes (reasonable limits per IP)
const configLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `config_${getEffectiveIpKey(req)}`,
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many config requests from this network. Try again later.')
});

const verifyTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `verify_token_${getEffectiveIpKey(req)}`,
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many token verification requests. Try again later.')
});

const refreshTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `refresh_token_${getEffectiveIpKey(req)}`,
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many token refresh requests. Try again later.')
});

const logoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `logout_${getEffectiveIpKey(req)}`,
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many logout requests. Try again later.')
});

// 2. Strict Sensitive Action Limiter: key by IP + normalized email (10 attempts / 15 min per IP+email)
const sensitiveAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const ipKey = getEffectiveIpKey(req);
    const email = getNormalizedEmail(req);
    return `${ipKey}:${email}`;
  },
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many attempts for this account from this IP. Try again in 15 minutes.')
});

// 3. Per-Email Cap across all IPs (30 attempts / 1 hour to prevent distributed brute-forcing)
const emailAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = getNormalizedEmail(req);
    if (!email) {
      return `ip_fallback_${getEffectiveIpKey(req)}`;
    }
    return `email_cap_${email}`;
  },
  skip: shouldSkipRateLimit,
  handler: createRateLimitHandler('Too many attempts for this account across multiple networks. Please try again later.')
});

const sensitiveLimiters = [emailAccountLimiter, sensitiveAuthLimiter];

// Non-strict routes with endpoint-specific reasonable limits
router.get('/config', configLimiter, getAuthConfig);
router.post('/refresh-token', refreshTokenLimiter, refreshToken);
router.post('/logout', logoutLimiter, logout);
router.get('/verify-token', verifyTokenLimiter, protect, verifyToken);
router.get('/me', verifyTokenLimiter, protect, verifyToken);
router.post('/logout-all', logoutLimiter, protect, logoutAll);

// Sensitive routes with strict (IP + email) and account-wide brute-force limits
router.post('/register', sensitiveLimiters, register);
router.post('/verify-otp', sensitiveLimiters, verifyOtp);
router.post('/verify-reset-otp', sensitiveLimiters, verifyResetOtp);
router.post('/resend-otp', sensitiveLimiters, resendOtp);
router.post('/login', sensitiveLimiters, login);
router.post('/forgot-password', sensitiveLimiters, forgotPassword);
router.post('/reset-password', sensitiveLimiters, resetPassword);
router.put('/change-password', protect, sensitiveLimiters, changePassword);

module.exports = router;
