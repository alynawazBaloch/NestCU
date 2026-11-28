const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const Report = require('../models/Report');

// POST /api/reports - create a new report
router.post('/', protect, async (req, res, next) => {
  try {
    const { type, module, refId, reason } = req.body;
    if (!type || !refId || !reason || !module) {
      return res.status(400).json({ error: 'Type, module, refId, and reason are required.' });
    }

    const report = new Report({
      reporter: req.user._id,
      type,
      module,
      refId,
      reason,
      status: 'pending'
    });

    await report.save();
    res.status(201).json({ message: 'Report submitted successfully.', report });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
