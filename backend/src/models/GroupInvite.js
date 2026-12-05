const mongoose = require('mongoose');

const groupInviteSchema = new mongoose.Schema({
  conversation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true,
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  invitedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected'],
    default: 'pending',
    index: true,
  },
}, {
  timestamps: true,
  strict: true,
});

groupInviteSchema.index({ conversation: 1, invitedUser: 1 }, { unique: true });

const GroupInvite = mongoose.model('GroupInvite', groupInviteSchema);
module.exports = GroupInvite;
