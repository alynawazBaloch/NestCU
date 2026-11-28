const mongoose = require('mongoose');

const techItemSchema = new mongoose.Schema({
  seller: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  category: {
    type: String,
    enum: ['Laptop', 'Calculator', 'Tablet', 'Accessory', 'Other'],
    required: true
  },
  condition: {
    type: String,
    enum: ['Excellent', 'Good', 'Fair'],
    required: true
  },
  price: {
    type: Number,
    required: true,
    min: 0.01
  },
  photos: [{
    type: String // Cloudinary URLs
  }],
  description: {
    type: String,
    trim: true
  },
  // Structured spec fields per category
  specs: {
    brand: { type: String, trim: true },
    processor: { type: String, trim: true },
    ram: { type: Number, min: 1, max: 256 }, // in GB
    storage: { type: String, trim: true }, // e.g. "512GB SSD", "1TB HDD", "256GB"
    screenSize: { type: String, trim: true }, // e.g. "15.6 inch"
    batteryHealth: { type: Number, min: 0, max: 100 }, // percentage
    yearOfPurchase: { type: Number, min: 2000, max: 2100 },
    model: { type: String, trim: true }, // for Calculator or general model name
    hasStylus: { type: Boolean, default: false }, // for Tablet
    accessoryType: { 
      type: String, 
      trim: true 
    },
    compatibleWith: { type: String, trim: true } // for Accessory
  },
  // Warranty & Receipt
  hasReceipt: {
    type: Boolean,
    default: false
  },
  hasWarranty: {
    type: Boolean,
    default: false
  },
  warrantyUntil: {
    type: String,
    trim: true
  },
  // Seller working condition verification checklist
  workingConditionChecklist: {
    bootsProperly: { type: Boolean, default: false },
    batteryHoldsCharge: { type: Boolean, default: false },
    screenHealthy: { type: Boolean, default: false }, // no dead pixels / lines
    keyboardFunctional: { type: Boolean, default: false },
    portsWorking: { type: Boolean, default: false }
  },
  // Bulk / Lot bundle listings
  isBundle: {
    type: Boolean,
    default: false
  },
  bundleItems: [{
    type: String,
    trim: true
  }],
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

techItemSchema.pre(/^find/, function(next) {
  this.find({ isActive: true, isDeleted: false });
  next();
});

const TechItem = mongoose.model('TechItem', techItemSchema);
module.exports = TechItem;
