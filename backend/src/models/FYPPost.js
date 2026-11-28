const mongoose = require('mongoose');

const fYPPostSchema = new mongoose.Schema({
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 10,
    maxlength: 100
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 50,
    maxlength: 2000
  },
  domains: {
    type: [String],
    required: true,
    validate: {
      validator: function(v) {
        return v && v.length >= 1;
      },
      message: 'At least one domain domain must be specified.'
    }
  },
  supervisorName: {
    type: String,
    trim: true
  },
  isGroupOpen: {
    type: Boolean,
    default: false
  },
  maxGroupMembers: {
    type: Number,
    min: 2,
    max: 5,
    default: 2
  },
  members: [
    {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      },
      status: {
        type: String,
        enum: ['pending', 'accepted'],
        default: 'pending'
      }
    }
  ],
  isSeniorReference: {
    type: Boolean,
    default: false
  },
  githubLink: {
    type: String,
    trim: true
  },
  docLink: {
    type: String,
    trim: true
  },
  upvotes: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  ],
  downvotes: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  ],
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'approved'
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

fYPPostSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const FYPPost = mongoose.model('FYPPost', fYPPostSchema);
module.exports = FYPPost;
