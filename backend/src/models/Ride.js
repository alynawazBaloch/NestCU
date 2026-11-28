const mongoose = require('mongoose');

const rideSchema = new mongoose.Schema({
  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  from: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  to: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  date: {
    type: Date,
    required: true
  },
  time: {
    type: String,
    required: true
  },
  seats: {
    type: Number,
    required: true,
    min: 1
  },
  seatsAvailable: {
    type: Number,
    required: true,
    min: 0
  },
  fare: {
    type: Number,
    default: null // null or 0 = free
  },
  splitFare: {
    type: Boolean,
    default: false
  },
  totalFare: {
    type: Number,
    default: null
  },
  recurringGroupId: {
    type: String,
    default: null
  },
  recurringType: {
    type: String,
    enum: ['none', 'daily', 'weekdays', 'weekly'],
    default: 'none'
  },
  vehicleModel: {
    type: String,
    required: true,
    trim: true,
    default: 'Vehicle'
  },
  vehicleColor: {
    type: String,
    required: true,
    trim: true,
    default: 'White'
  },
  plateNumber: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    default: 'ABC-123'
  },
  genderPreference: {
    type: String,
    enum: ['any', 'same_gender_only'],
    default: 'any'
  },
  status: {
    type: String,
    enum: ['active', 'in_progress', 'completed', 'cancelled', 'expired'],
    default: 'active'
  },
  passengers: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'rejected', 'cancelled'],
      default: 'pending'
    },
    requestedAt: {
      type: Date,
      default: Date.now
    }
  }],
  waitlist: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  }],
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

rideSchema.index({ status: 1, date: 1 });
rideSchema.index({ driver: 1, status: 1 });
rideSchema.index({ recurringGroupId: 1 });

rideSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Ride = mongoose.model('Ride', rideSchema);
module.exports = Ride;
