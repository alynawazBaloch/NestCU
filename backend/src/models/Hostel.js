const mongoose = require('mongoose');

const hostelSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  address: {
    type: String,
    required: true,
    trim: true
  },
  distanceFromCUI: {
    type: Number,
    required: true,
    min: 0
  },
  pricePerMonth: {
    type: Number,
    required: true,
    min: 0
  },
  genderPolicy: {
    type: String,
    enum: ['male', 'female', 'mixed'],
    required: true
  },
  amenities: [{
    type: String
  }],
  photos: [{
    type: String // Cloudinary URLs
  }],
  description: {
    type: String,
    required: true
  },
  contactNumber: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'changes_requested', 're_review'],
    default: 'approved'
  },
  rejectionReason: {
    type: String
  },
  changesRequestedNotes: {
    type: String
  },
  coordinates: {
    lat: { type: Number },
    lng: { type: Number }
  },
  isCameraUploaded: {
    type: Boolean,
    default: false
  },
  visitRequestsCount: {
    type: Number,
    default: 0
  },
  averageRating: {
    type: Number,
    default: 0
  },
  reviewsCount: {
    type: Number,
    default: 0
  },
  ratingBreakdown: {
    1: { type: Number, default: 0 },
    2: { type: Number, default: 0 },
    3: { type: Number, default: 0 },
    4: { type: Number, default: 0 },
    5: { type: Number, default: 0 }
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

hostelSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Hostel = mongoose.model('Hostel', hostelSchema);
module.exports = Hostel;
