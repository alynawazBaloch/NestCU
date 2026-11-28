const express = require('express');
const AppConfig = require('../models/AppConfig');
const { protect, requireAdmin } = require('../middleware/auth.middleware');

const router = express.Router();

// GET /api/app-config - public, no auth required
router.get('/', async (req, res, next) => {
  try {
    let config = await AppConfig.findOne().sort({ createdAt: -1 });
    if (!config) {
      config = await AppConfig.create({
        minVersion: process.env.APP_MIN_VERSION || '1.0.0',
        latestVersion: process.env.APP_LATEST_VERSION || '1.0.0',
        maintenance: process.env.MAINTENANCE_MODE === 'true',
        message: 'NestCU is currently undergoing scheduled maintenance. Please check back shortly.',
        updateUrl: 'https://github.com/alynawazBaloch/NestCU/releases'
      });
    }

    res.status(200).json({
      minVersion: config.minVersion,
      latestVersion: config.latestVersion,
      policyVersion: config.policyVersion || '1.0.0',
      maintenance: config.maintenance,
      message: config.message,
      updateUrl: config.updateUrl
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/app-config - admin only
router.put('/', protect, requireAdmin, async (req, res, next) => {
  try {
    const { minVersion, latestVersion, policyVersion, maintenance, message, updateUrl } = req.body;
    let config = await AppConfig.findOne().sort({ createdAt: -1 });
    if (!config) {
      config = new AppConfig();
    }

    if (minVersion !== undefined) config.minVersion = minVersion;
    if (latestVersion !== undefined) config.latestVersion = latestVersion;
    if (policyVersion !== undefined) config.policyVersion = policyVersion;
    if (maintenance !== undefined) config.maintenance = Boolean(maintenance);
    if (message !== undefined) config.message = message;
    if (updateUrl !== undefined) config.updateUrl = updateUrl;

    await config.save();

    res.status(200).json({
      message: 'App configuration updated successfully',
      config
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
