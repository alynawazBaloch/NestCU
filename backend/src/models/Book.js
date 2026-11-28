const mongoose = require('mongoose');

function normalizeCourseCode(code) {
  if (!code || typeof code !== 'string') return '';
  const cleaned = code.trim().toUpperCase().replace(/[\s_]+/g, '-');
  const match = cleaned.match(/^([A-Z]+)-?(\d+)$/);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }
  return cleaned;
}

const bundleItemSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  author: {
    type: String,
    required: true,
    trim: true
  },
  condition: {
    type: String,
    enum: ['Like New', 'Good', 'Fair', 'Poor'],
    default: 'Good'
  }
}, { _id: false });

const bookSchema = new mongoose.Schema({
  seller: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  author: {
    type: String,
    required: true,
    trim: true
  },
  isbn: {
    type: String,
    trim: true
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
    enum: ['Like New', 'Good', 'Fair', 'Poor'],
    required: true
  },
  price: {
    type: Number,
    default: null // null if exchangeOnly
  },
  exchangeOnly: {
    type: Boolean,
    default: false
  },
  isBundle: {
    type: Boolean,
    default: false
  },
  bundleItems: [bundleItemSchema],
  coverPhoto: {
    type: String // Cloudinary URL or OpenLibrary cover URL
  },
  description: {
    type: String
  },
  status: {
    type: String,
    enum: ['available', 'sold'],
    default: 'available'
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
  timestamps: true
});

bookSchema.pre('save', function(next) {
  if (this.courseCode) {
    this.courseCode = normalizeCourseCode(this.courseCode);
  }
  if (this.exchangeOnly) {
    this.price = null;
  }
  next();
});

bookSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const Book = mongoose.model('Book', bookSchema);
Book.normalizeCourseCode = normalizeCourseCode;
module.exports = Book;
