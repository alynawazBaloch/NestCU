const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  target: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  module: {
    type: String,
    enum: ['ride', 'hostel', 'book', 'tech'],
    default: 'ride'
  },
  refId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5
  },
  comment: {
    type: String
  },
  showedUp: {
    type: Boolean,
    default: true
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

reviewSchema.index({ author: 1, refId: 1, module: 1 }, { unique: true });

reviewSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

// Calculate average rating static method
reviewSchema.statics.calculateAverageRating = async function(userId) {
  const stats = await this.aggregate([
    { $match: { target: userId, isActive: true, isDeleted: false } },
    { $group: { _id: '$target', avgRating: { $avg: '$rating' } } }
  ]);
  
  const avg = stats.length > 0 ? parseFloat(stats[0].avgRating.toFixed(1)) : 0;
  await mongoose.model('User').findByIdAndUpdate(userId, { communityRating: avg });
};

// Post-save hook to calculate rating
reviewSchema.post('save', async function() {
  try {
    await this.constructor.calculateAverageRating(this.target);
  } catch (e) {}
});

// Post-remove hook to recalculate rating
reviewSchema.post('remove', async function() {
  try {
    await this.constructor.calculateAverageRating(this.target);
  } catch (e) {}
});

const Review = mongoose.model('Review', reviewSchema);
module.exports = Review;
