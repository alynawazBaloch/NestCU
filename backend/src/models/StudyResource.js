const mongoose = require('mongoose');

const studyResourceSchema = new mongoose.Schema({
  uploader: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  courseCode: {
    type: String,
    required: true,
    trim: true
  },
  semester: {
    type: Number,
    required: true,
    min: 1,
    max: 8
  },
  type: {
    type: String,
    enum: ['Past Paper', 'Notes', 'Summary', 'Slides', 'Other'],
    required: true
  },
  fileUrl: {
    type: String,
    required: true,
    trim: true
  },
  fileType: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  downloadCount: {
    type: Number,
    default: 0
  },
  isRecommended: {
    type: Boolean,
    default: false
  },
  isPinned: {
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
  strict: true
});

studyResourceSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const StudyResource = mongoose.model('StudyResource', studyResourceSchema);
module.exports = StudyResource;
