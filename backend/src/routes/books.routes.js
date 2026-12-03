const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const {
  getBooks,
  createBook,
  getBookById,
  updateBook,
  deleteBook,
  updateBookStatus,
  getFairPrice,
  proposeExchange,
  toggleSaveBook,
  getSavedBooks,
  getStaleListings,
  createSavedSearch,
  getSavedSearches,
  deleteSavedSearch
} = require('../controllers/books.controller');

router.use(protect);

// Specific routes before :id
router.get('/fair-price', getFairPrice);
router.get('/saved', getSavedBooks);
router.get('/seller/stale-check', getStaleListings);

router.route('/saved-searches')
  .get(getSavedSearches)
  .post(createSavedSearch);

router.delete('/saved-searches/:id', deleteSavedSearch);

const bookPhotoUpload = upload.fields([
  { name: 'photos', maxCount: 1 },
  { name: 'cover', maxCount: 1 },
  { name: 'coverPhoto', maxCount: 1 }
]);

router.route('/')
  .get(getBooks)
  .post(bookPhotoUpload, createBook);

router.post('/:id/save', toggleSaveBook);
router.post('/:id/exchange-proposal', proposeExchange);
router.put('/:id/status', updateBookStatus);

router.route('/:id')
  .get(getBookById)
  .put(updateBook)
  .delete(deleteBook);

module.exports = router;
