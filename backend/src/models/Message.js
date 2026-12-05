const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true
  },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    enum: ['text', 'image', 'audio', 'system'],
    default: 'text'
  },
  text: {
    type: String,
    default: '',
    trim: true,
    maxlength: 2000
  },
  attachment: {
    type: String,
    default: null
  },
  audioUrl: {
    type: String,
    default: ''
  },
  audioDuration: {
    type: Number,
    default: 0
  },
  waveform: {
    type: [Number],
    default: []
  },
  deliveredTo: {
    type: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    default: []
  },
  readBy: {
    type: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    default: []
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

messageSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Message = mongoose.model('Message', messageSchema);
module.exports = Message;
