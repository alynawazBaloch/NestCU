const mongoose = require('mongoose');

const savedSearchSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  module: {
    type: String,
    enum: ['book', 'hostel', 'ride', 'tech'],
    default: 'book'
  },
  courseCode: {
    type: String,
    trim: true
  },
  semester: {
    type: String,
    trim: true
  },
  condition: {
    type: String,
    trim: true
  },
  maxPrice: {
    type: Number
  },
  q: {
    type: String,
    trim: true
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

const SavedSearch = mongoose.model('SavedSearch', savedSearchSchema);
module.exports = SavedSearch;
