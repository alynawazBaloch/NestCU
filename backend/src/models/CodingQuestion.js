const mongoose = require('mongoose');

const codingQuestionSchema = new mongoose.Schema({
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 15,
    maxlength: 150
  },
  language: {
    type: String,
    required: true,
    trim: true
  },
  course: {
    type: String,
    required: true,
    trim: true
  },
  codeSnippet: {
    type: String,
    trim: true
  },
  errorMessage: {
    type: String,
    trim: true
  },
  screenshots: {
    type: [String],
    default: []
  },
  status: {
    type: String,
    enum: ['open', 'solved'],
    default: 'open'
  },
  solvedAnswerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CodingAnswer'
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

codingQuestionSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const CodingQuestion = mongoose.model('CodingQuestion', codingQuestionSchema);
module.exports = CodingQuestion;
