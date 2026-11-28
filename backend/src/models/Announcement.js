const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  body: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000
  },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  audience: {
    type: String,
    enum: ['all', 'department', 'year'],
    default: 'all'
  },
  targetDepartment: {
    type: String,
    default: null
  },
  targetYear: {
    type: String,
    default: null
  },
  recipientCount: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

announcementSchema.index({ createdAt: -1 });

const Announcement = mongoose.model('Announcement', announcementSchema);
module.exports = Announcement;
