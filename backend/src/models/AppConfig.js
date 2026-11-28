const mongoose = require('mongoose');

const appConfigSchema = new mongoose.Schema({
  minVersion: {
    type: String,
    required: true,
    default: '1.0.0'
  },
  latestVersion: {
    type: String,
    required: true,
    default: '1.0.0'
  },
  policyVersion: {
    type: String,
    required: true,
    default: '1.0.0'
  },
  maintenance: {
    type: Boolean,
    default: false
  },
  message: {
    type: String,
    default: 'NestCU is currently undergoing scheduled maintenance. Please check back shortly.'
  },
  updateUrl: {
    type: String,
    default: 'https://github.com/alynawazBaloch/NestCU/releases'
  }
}, {
  timestamps: true
});

const AppConfig = mongoose.model('AppConfig', appConfigSchema);
module.exports = AppConfig;
