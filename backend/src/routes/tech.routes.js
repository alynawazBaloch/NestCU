const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const {
  getTechItems,
  createTechItem,
  getTechItemById,
  updateTechItem,
  deleteTechItem,
  updateTechItemStatus,
  toggleSaveTech,
  getSavedTech,
  createOffer,
  getOffers,
  updateOffer,
  withdrawOffer
} = require('../controllers/tech.controller');

router.use(protect);

router.route('/')
  .get(getTechItems)
  .post(upload.array('photos', 5), createTechItem);

// Saved / Wishlist endpoints (must be before :id routes)
router.get('/saved', getSavedTech);
router.post('/:id/save', toggleSaveTech);

// Offer negotiation endpoints
router.route('/:id/offers')
  .post(createOffer)
  .get(getOffers);

router.route('/:id/offers/:offerId')
  .put(updateOffer)
  .delete(withdrawOffer);

router.route('/:id')
  .get(getTechItemById)
  .put(updateTechItem)
  .delete(deleteTechItem);

router.route('/:id/status').put(updateTechItemStatus);

module.exports = router;
