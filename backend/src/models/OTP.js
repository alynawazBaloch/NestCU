const mongoose = require('mongoose');
const crypto = require('crypto');

// In-memory test cache to allow test runners to fetch the generated code in non-production environments
// without storing ANY plaintext code in the database.
const testOtpCache = new Map();

const getOtpSecret = () => {
  return process.env.OTP_SECRET || process.env.JWT_ACCESS_SECRET || 'nestcu_secure_otp_server_hmac_secret';
};

const otpSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    index: true
  },
  // Store only the HMAC-SHA256 hash in the database
  otpHash: {
    type: String,
    required: true
  },
  purpose: {
    type: String,
    required: true,
    enum: ['registration', 'password_reset']
  },
  attempts: {
    type: Number,
    default: 0
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expireAfterSeconds: 0 } // auto-cleanup from MongoDB immediately when expiresAt is reached
  },
  isUsed: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Static helper to compute HMAC-SHA256
otpSchema.statics.hashOtp = function(email, purpose, code) {
  const secret = getOtpSecret();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanCode = String(code).trim();
  return crypto.createHmac('sha256', secret)
    .update(`${cleanEmail}:${purpose}:${cleanCode}`)
    .digest('hex');
};

// Static helper to store in test cache for non-production environments
otpSchema.statics.setTestCode = function(email, purpose, code) {
  if (process.env.NODE_ENV !== 'production') {
    const cleanEmail = String(email).trim().toLowerCase();
    testOtpCache.set(`${cleanEmail}:${purpose}`, String(code).trim());
  }
};

// Instance method to verify a candidate OTP code with constant-time equality check
otpSchema.methods.verifyCode = function(candidateCode) {
  if (!candidateCode || typeof candidateCode !== 'string') return false;
  if (!this.otpHash) return false;
  
  const expectedHash = otpSchema.statics.hashOtp(this.email, this.purpose, candidateCode);
  if (expectedHash.length !== this.otpHash.length) return false;

  const expectedBuf = Buffer.from(expectedHash, 'hex');
  const storedBuf = Buffer.from(this.otpHash, 'hex');
  
  if (expectedBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, storedBuf);
};

// Virtual 'otp' for in-memory non-production cache only (plain-text codes are never persisted to MongoDB)
otpSchema.virtual('otp').get(function() {
  if (process.env.NODE_ENV !== 'production') {
    const cleanEmail = String(this.email).trim().toLowerCase();
    return testOtpCache.get(`${cleanEmail}:${this.purpose}`) || undefined;
  }
  return undefined;
});

otpSchema.pre(/^find/, function(next) {
  this.find({ isDeleted: false });
  next();
});

const OTP = mongoose.model('OTP', otpSchema);
module.exports = OTP;
