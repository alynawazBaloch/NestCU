const mongoose = require('mongoose');

const bannedEmailSchema = new mongoose.Schema({
  emailHash: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  reason: {
    type: String,
    default: 'Violation of NestCU safety or terms of service'
  },
  bannedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

const BannedEmail = mongoose.model('BannedEmail', bannedEmailSchema);
module.exports = BannedEmail;

