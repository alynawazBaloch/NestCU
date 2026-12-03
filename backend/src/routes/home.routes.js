const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { getExploreFeed, getRecentListings, searchAll } = require('../controllers/home.controller');

router.use(protect);

router.get('/', getExploreFeed);
router.get('/feed', getExploreFeed);
router.get('/explore', getExploreFeed);
router.get('/recent-listings', getRecentListings);
router.get('/search', searchAll);

module.exports = router;
