const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  participants: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    }
  ],
  isGroup: {
    type: Boolean,
    default: false,
    index: true
  },
  groupName: {
    type: String,
    trim: true,
    maxlength: 80,
    default: ''
  },
  groupDescription: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ''
  },
  groupAvatar: {
    type: String,
    default: ''
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  admins: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  ],
  groupSettings: {
    onlyAdminsCanMessage: { type: Boolean, default: false },
    onlyAdminsCanEditInfo: { type: Boolean, default: true },
    onlyAdminsCanAddMembers: { type: Boolean, default: false }
  },
  context: {
    module: {
      type: String,
      enum: ['ride', 'hostel', 'book', 'tech'],
      default: null
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    }
  },
  contextType: {
    type: String,
    enum: ['general', 'ride', 'hostel', 'book', 'tech'],
    default: 'general',
    index: true
  },
  contextTitle: {
    type: String,
    trim: true,
    maxlength: 120,
    default: ''
  },
  requestStatus: {
    type: String,
    enum: ['active', 'pending', 'declined'],
    default: 'active',
    index: true
  },
  requestedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  lastMessage: {
    text: { type: String, default: '' },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: null }
  },
  unreadCounts: {
    type: Map,
    of: Number,
    default: {}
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

conversationSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Conversation = mongoose.model('Conversation', conversationSchema);
module.exports = Conversation;
