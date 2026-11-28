const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const {
  getRides,
  createRide,
  getRideById,
  getRideEta,
  updateRide,
  deleteRide,
  cancelRecurringSeries,
  requestRide,
  joinWaitlist,
  cancelMyRequest,
  manageRequestStatus,
  updateRideStatus,
  triggerRideSos,
  rateDriverOrPassenger,
  getMyPostedRides,
  getMyRequestedRides
} = require('../controllers/rides.controller');

router.use(protect);

router.route('/')
  .get(getRides)
  .post(createRide);

router.route('/my/posted').get(getMyPostedRides);
router.route('/my/requested').get(getMyRequestedRides);

router.route('/series/:recurringGroupId').delete(cancelRecurringSeries);

router.route('/:id/eta').get(getRideEta);

router.route('/:id')
  .get(getRideById)
  .put(updateRide)
  .delete(deleteRide);

router.route('/:id/status').put(updateRideStatus);
router.route('/:id/sos').post(triggerRideSos);

router.route('/:id/request')
  .post(requestRide)
  .delete(cancelMyRequest);

router.route('/:id/waitlist').post(joinWaitlist);

router.route('/:id/request/:userId').put(manageRequestStatus);
router.route('/:id/rate').post(rateDriverOrPassenger);

module.exports = router;
