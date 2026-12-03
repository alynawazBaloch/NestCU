const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const {
  getHostels,
  createHostel,
  getHostelById,
  updateHostel,
  deleteHostel,
  createHostelReview,
  getMyHostels,
  requestHostelVisit,
  toggleSaveHostel,
  getSavedHostels,
  getRoommateMatches,
  updateRoommateProfile
} = require('../controllers/hostels.controller');

router.use(protect);

router.route('/')
  .get(getHostels)
  .post(upload.array('photos', 6), createHostel);

router.route('/my/listings').get(getMyHostels);
router.route('/saved').get(getSavedHostels);
router.route('/profile/roommate-profile').put(updateRoommateProfile);

router.route('/:id')
  .get(getHostelById)
  .put(upload.array('photos', 6), updateHostel)
  .delete(deleteHostel);

router.route('/:id/review').post(createHostelReview);
router.route('/:id/visit-request').post(requestHostelVisit);
router.route('/:id/save').post(toggleSaveHostel);
router.route('/:id/roommates').get(getRoommateMatches);

module.exports = router;
