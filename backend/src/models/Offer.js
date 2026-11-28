const mongoose = require('mongoose');

const offerSchema = new mongoose.Schema({
  techItem: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TechItem',
    required: true
  },
  buyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  seller: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01
  },
  message: {
    type: String,
    trim: true,
    default: ''
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined', 'countered', 'withdrawn', 'closed'],
    default: 'pending'
  },
  counterAmount: {
    type: Number,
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
  timestamps: true,
  strict: true
});

offerSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Offer = mongoose.model('Offer', offerSchema);
module.exports = Offer;
