const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    validate: {
      validator: function(v) {
        return emailRegex.test(v);
      },
      message: props => `${props.value} is not a valid email address!`
    }
  },
  password: {
    type: String
  },
  passwordHash: {
    type: String
  },
  name: {
    type: String,
    required: true,
    minlength: 3,
    trim: true
  },
  rollNumber: {
    type: String,
    trim: true,
    uppercase: true,
    index: true
  },
  friends: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  }],
  department: {
    type: String,
    enum: ['BCS', 'BSE', 'BEE', 'MBA', 'BBA', 'BSCS', 'other']
  },
  yearOfStudy: {
    type: String,
    enum: ['1st Year', '2nd Year', '3rd Year', '4th Year']
  },
  role: {
    type: String,
    enum: ['student', 'admin'],
    default: 'student'
  },
  verified: {
    type: Boolean,
    default: false,
    alias: 'isEmailVerified'
  },
  status: {
    type: String,
    enum: ['active', 'suspended', 'banned'],
    default: 'active'
  },
  phone: {
    type: String,
    trim: true
  },
  gender: {
    type: String,
    enum: ['male', 'female', 'other', 'unspecified'],
    default: 'unspecified'
  },
  emergencyContactName: {
    type: String,
    trim: true,
    default: ''
  },
  emergencyContactPhone: {
    type: String,
    trim: true,
    default: ''
  },
  expoPushToken: {
    type: String,
    trim: true,
    default: null
  },
  avatarUrl: {
    type: String,
    trim: true
  },
  notificationSettings: {
    rideUpdates: { type: Boolean, default: true },
    newMessages: { type: Boolean, default: true },
    messages: { type: Boolean, default: true },
    bookInquiries: { type: Boolean, default: true },
    techInquiries: { type: Boolean, default: true },
    academicActivity: { type: Boolean, default: true },
    announcements: { type: Boolean, default: true },
    quietHours: {
      enabled: { type: Boolean, default: false },
      start: { type: String, default: '22:00' },
      end: { type: String, default: '07:00' }
    }
  },
  privacySettings: {
    showPhone: { type: Boolean, default: false },
    allowStrangerMessages: { type: Boolean, default: true },
    hideMessagePreviews: { type: Boolean, default: false }
  },
  savedHostels: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hostel'
  }],
  savedBooks: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Book'
  }],
  savedTech: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TechItem'
  }],
  savedResources: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StudyResource'
  }],
  savedQuestions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CodingQuestion'
  }],
  savedFYP: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'FYPPost'
  }],
  blockedUsers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  tokenVersion: {
    type: Number,
    default: 0
  },
  consentAcceptedAt: {
    type: Date,
    default: Date.now
  },
  policyVersion: {
    type: String,
    default: '1.0.0'
  },
  reputationPoints: {
    type: Number,
    default: 0
  },
  preferences: {
    darkMode: {
      type: Boolean,
      default: false
    }
  },
  roommateProfile: {
    isLooking: { type: Boolean, default: false },
    cleanliness: { 
      type: String, 
      enum: ['very_clean', 'moderate', 'relaxed', 'any'], 
      default: 'moderate' 
    },
    sleepSchedule: { 
      type: String, 
      enum: ['early_bird', 'night_owl', 'flexible', 'any'], 
      default: 'flexible' 
    },
    lifestyle: { 
      type: String, 
      enum: ['quiet_studious', 'social_active', 'balanced', 'any'], 
      default: 'balanced' 
    },
    note: { type: String, default: '', maxlength: 200 }
  },
  communityRating: {
    type: Number,
    default: 0
  },
  noShowCount: {
    type: Number,
    default: 0
  },
  listingsCount: {
    rides: { type: Number, default: 0 },
    hostels: { type: Number, default: 0 },
    books: { type: Number, default: 0 },
    tech: { type: Number, default: 0 }
  },
  suspendedUntil: {
    type: Date,
    default: null
  },
  banReason: {
    type: String,
    default: null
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
  timestamps: true
});

// Pre-save hook: auto-extract rollNumber + bcrypt password hashing (strict isModified guard)
userSchema.pre('save', async function(next) {
  if (!this.rollNumber && this.email) {
    const prefix = String(this.email).split('@')[0]?.trim().toUpperCase();
    if (prefix && (/^[A-Z]{2}\d{2}-[A-Z]{2,5}-\d{1,4}$/i.test(prefix) || this.email.toLowerCase().endsWith('@cuiatk.edu.pk'))) {
      this.rollNumber = prefix;
    }
  }

  if (!this.isModified('password') || !this.password || this.isModified('passwordHash')) {
    if (this.password && this.isModified('passwordHash')) {
      this.password = undefined;
    }
    return next();
  }

  try {
    const salt = await bcrypt.genSalt(12);
    this.passwordHash = await bcrypt.hash(this.password, salt);
    this.password = undefined;
    next();
  } catch (err) {
    next(err);
  }
});

// Method to verify password match against passwordHash
userSchema.methods.matchPassword = async function(enteredPassword) {
  if (!this.passwordHash) return false;
  return await bcrypt.compare(enteredPassword, this.passwordHash);
};

// Enforce query filters for soft delete by default on find queries
userSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const User = mongoose.model('User', userSchema);
module.exports = User;
