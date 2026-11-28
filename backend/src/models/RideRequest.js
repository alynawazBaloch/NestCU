const mongoose = require('mongoose');

const rideRequestSchema = new mongoose.Schema({
  ride: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ride',
    required: true
  },
  passenger: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'rejected', 'cancelled', 'waitlisted'],
    default: 'pending'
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

rideRequestSchema.index({ ride: 1, passenger: 1 });
rideRequestSchema.index({ passenger: 1, status: 1 });

rideRequestSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const RideRequest = mongoose.model('RideRequest', rideRequestSchema);
module.exports = RideRequest;
