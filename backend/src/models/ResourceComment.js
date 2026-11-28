const mongoose = require('mongoose');

const resourceCommentSchema = new mongoose.Schema({
  resource: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StudyResource',
    required: true
  },
  reviewer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5
  },
  comment: {
    type: String,
    trim: true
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

resourceCommentSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const ResourceComment = mongoose.model('ResourceComment', resourceCommentSchema);
module.exports = ResourceComment;
