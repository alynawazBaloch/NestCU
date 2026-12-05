const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const {
  searchPeers,
  getFriendsOverview,
  sendFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
  cancelFriendRequest,
  unfriend,
} = require('../controllers/friends.controller');

router.use(protect);

router.get('/search', searchPeers);
router.get('/', getFriendsOverview);
router.post('/request/:userId', sendFriendRequest);
router.post('/accept/:requestId', acceptFriendRequest);
router.post('/decline/:requestId', declineFriendRequest);
router.delete('/request/:requestId', cancelFriendRequest);
router.delete('/:userId', unfriend);

module.exports = router;
