const crypto = require('crypto');
const Ride = require('../models/Ride');
const RideRequest = require('../models/RideRequest');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const Report = require('../models/Report');
const User = require('../models/User');
const { emitToRoom, getDriverLocation, clearDriverLocation } = require('../services/socket.service');
const { sendPushNotification, sendAdminEmergencyPush, createAppNotification } = require('../services/push.service');

// Helper to notify a user both in DB and via socket room
const createNotification = async ({ userId, type, title, body, refId }) => {
  return await createAppNotification({
    userId,
    type: type || 'ride',
    module: 'rides',
    title,
    body,
    refId,
    preferenceKey: 'rideUpdates'
  });
};

// Auto-expire past rides (non-blocking). Only expire dates strictly prior to yesterday to avoid timezone boundary issues.
const autoExpirePastRides = async () => {
  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);

    await Ride.updateMany(
      { status: 'active', date: { $lt: yesterday } },
      { $set: { status: 'expired' } }
    );
  } catch (e) {
    console.error('Auto-expire rides error:', e.message);
  }
};

exports.getRides = async (req, res, next) => {
  try {
    autoExpirePastRides();

    const { date, from, to, minSeats, exclude, sameGenderOnly } = req.query;
    const filter = { status: 'active', isActive: true, isDeleted: false };

    // Debug: Check raw count of all active non-deleted rides in database
    const rawActiveCount = await Ride.countDocuments({ status: 'active', isActive: true, isDeleted: false });

    if (date) {
      const queryDate = new Date(date);
      const startOfDay = new Date(queryDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(queryDate);
      endOfDay.setHours(23, 59, 59, 999);
      filter.date = { $gte: startOfDay, $lte: endOfDay };
    } else {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setHours(0, 0, 0, 0);
      filter.date = { $gte: yesterday };
    }

    const andClauses = [];
    if (from && from.trim()) {
      andClauses.push({
        $or: [
          { 'from.address': new RegExp(from.trim(), 'i') },
          { from: new RegExp(from.trim(), 'i') }
        ]
      });
    }
    if (to && to.trim()) {
      andClauses.push({
        $or: [
          { 'to.address': new RegExp(to.trim(), 'i') },
          { to: new RegExp(to.trim(), 'i') }
        ]
      });
    }
    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    if (minSeats) {
      const parsedMinSeats = parseInt(minSeats, 10);
      if (!isNaN(parsedMinSeats) && parsedMinSeats > 0) {
        filter.seatsAvailable = { $gte: parsedMinSeats };
      }
    }
    
    if (exclude === 'me' && req.user) {
      filter.driver = { $ne: req.user._id };
    }

    console.log(`\n🔍 [DEBUG GET /api/rides]`);
    console.log(`   User Requesting   : ${req.user ? `${req.user.name} (${req.user._id})` : 'Anonymous'}`);
    console.log(`   Query Params      :`, req.query);
    console.log(`   Raw Active Rides  : ${rawActiveCount}`);
    console.log(`   Constructed Filter:`, JSON.stringify(filter, null, 2));

    let rides = await Ride.find(filter)
      .populate('driver', 'name email avatarUrl phone department yearOfStudy communityRating noShowCount gender')
      .populate('passengers.user', 'name avatarUrl gender')
      .sort({ date: 1 })
      .limit(30);

    console.log(`   Matched Rides Count: ${rides.length}`);
    if (rides.length > 0) {
      console.log(`   Matched Rides Info :`, rides.map(r => ({ id: r._id, driver: r.driver?._id, date: r.date, from: r.from?.address || r.from, to: r.to?.address || r.to, seatsAvailable: r.seatsAvailable })));
    }
    console.log(`==================================================\n`);

    // Client/query gender filter: If user requests same gender only, filter appropriately
    if (sameGenderOnly === 'true' && req.user) {
      const userGender = req.user.gender;
      if (userGender && userGender !== 'unspecified') {
        rides = rides.filter(r => {
          if (r.genderPreference === 'same_gender_only') {
            return r.driver?.gender === userGender;
          }
          return true;
        });
      }
    }

    res.status(200).json({ rides });
  } catch (error) {
    next(error);
  }
};

exports.createRide = async (req, res, next) => {
  try {
    const { 
      from, 
      to, 
      date, 
      time, 
      seats, 
      fare, 
      splitFare, 
      recurringType,
      vehicleModel,
      vehicleColor,
      plateNumber,
      genderPreference
    } = req.body;

    if (!from || !to || !date || !time || seats === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (!vehicleModel || !vehicleColor || !plateNumber) {
      return res.status(400).json({ error: 'Vehicle model, color, and plate number are required.' });
    }

    if (seats <= 0) {
      return res.status(400).json({ error: 'Seats must be greater than 0' });
    }

    if (fare !== undefined && fare !== null && fare < 0) {
      return res.status(400).json({ error: 'Fare cannot be negative' });
    }

    const normGenderPref = genderPreference === 'same_gender_only' ? 'same_gender_only' : 'any';

    // Verify driver has a gender on file if same_gender_only is selected
    if (normGenderPref === 'same_gender_only') {
      const driverUser = await User.findById(req.user._id);
      if (!driverUser.gender || driverUser.gender === 'unspecified') {
        return res.status(400).json({
          error: 'Please set your gender in your profile settings before offering same-gender-only rides.'
        });
      }
    }

    // Rate limiting: Maximum 5 active rides per driver concurrently
    const activeRidesCount = await Ride.countDocuments({
      driver: req.user._id,
      status: { $in: ['active', 'in_progress'] },
      isActive: true,
      isDeleted: false
    });

    if (activeRidesCount >= 5) {
      return res.status(400).json({
        error: 'Active ride limit reached (max 5). Complete or cancel existing rides before offering new ones.'
      });
    }

    const rideDate = new Date(date);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    
    if (rideDate < startOfToday) {
      return res.status(400).json({ error: 'Ride date cannot be in the past' });
    }

    const normalizeLocation = (loc, defaultLat, defaultLng) => {
      if (typeof loc === 'string') {
        return { address: loc, lat: defaultLat, lng: defaultLng };
      }
      if (typeof loc === 'object' && loc.address) {
        return {
          address: loc.address,
          lat: loc.lat || defaultLat,
          lng: loc.lng || defaultLng
        };
      }
      return { address: String(loc), lat: defaultLat, lng: defaultLng };
    };

    const normFrom = normalizeLocation(from, 33.7660, 72.3600);
    const normTo = normalizeLocation(to, 33.7680, 72.3650);
    const parsedFare = fare !== undefined && fare !== null ? parseFloat(fare) : null;
    const recurrence = ['daily', 'weekdays', 'weekly'].includes(recurringType) ? recurringType : 'none';

    const cleanModel = String(vehicleModel).trim();
    const cleanColor = String(vehicleColor).trim();
    const cleanPlate = String(plateNumber).trim().toUpperCase();

    let recurringGroupId = null;
    const createdRides = [];

    if (recurrence !== 'none') {
      recurringGroupId = crypto.randomUUID ? crypto.randomUUID() : `rec_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      
      const occurrences = [];
      const baseDate = new Date(rideDate);
      const maxDays = recurrence === 'weekly' ? 28 : (recurrence === 'weekdays' ? 20 : 14);

      for (let dayOffset = 0; occurrences.length < maxDays; dayOffset++) {
        const occDate = new Date(baseDate);
        occDate.setDate(baseDate.getDate() + dayOffset);
        const dayOfWeek = occDate.getDay();

        if (recurrence === 'weekdays' && (dayOfWeek === 0 || dayOfWeek === 6)) {
          continue;
        }
        if (recurrence === 'weekly' && dayOffset % 7 !== 0) {
          continue;
        }

        occurrences.push(occDate);
        if (occurrences.length >= 10) break;
      }

      for (const occDate of occurrences) {
        const r = new Ride({
          driver: req.user._id,
          from: normFrom,
          to: normTo,
          date: occDate,
          time,
          seats,
          seatsAvailable: seats,
          fare: parsedFare,
          splitFare: !!splitFare,
          totalFare: parsedFare,
          vehicleModel: cleanModel,
          vehicleColor: cleanColor,
          plateNumber: cleanPlate,
          genderPreference: normGenderPref,
          recurringGroupId,
          recurringType: recurrence,
          status: 'active',
          isActive: true,
          isDeleted: false
        });
        await r.save();
        createdRides.push(r);
      }

      return res.status(201).json({
        message: `Recurring ride series (${createdRides.length} occurrences) scheduled successfully`,
        ride: createdRides[0],
        recurringCount: createdRides.length,
        recurringGroupId
      });
    }

    // Single ride creation
    const ride = new Ride({
      driver: req.user._id,
      from: normFrom,
      to: normTo,
      date: rideDate,
      time,
      seats,
      seatsAvailable: seats,
      fare: parsedFare,
      splitFare: !!splitFare,
      totalFare: parsedFare,
      vehicleModel: cleanModel,
      vehicleColor: cleanColor,
      plateNumber: cleanPlate,
      genderPreference: normGenderPref,
      recurringType: 'none',
      status: 'active',
      isActive: true,
      isDeleted: false
    });

    await ride.save();

    console.log(`\n🚗 [DEBUG POST /api/rides SAVED RIDE]`);
    console.log(`   Ride ID        : ${ride._id}`);
    console.log(`   Driver ID      : ${ride.driver}`);
    console.log(`   Date           : ${ride.date.toISOString()}`);
    console.log(`   Time           : ${ride.time}`);
    console.log(`   Seats Available: ${ride.seatsAvailable} / ${ride.seats}`);
    console.log(`   Status         : ${ride.status}`);
    console.log(`   isActive       : ${ride.isActive}`);
    console.log(`   isDeleted      : ${ride.isDeleted}`);
    console.log(`   From / To      : ${ride.from?.address} ➔ ${ride.to?.address}`);
    console.log(`==================================================\n`);

    res.status(201).json({ message: 'Ride offered successfully', ride });
  } catch (error) {
    next(error);
  }
};

exports.getRideById = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id)
      .populate('driver', 'name email avatarUrl phone department yearOfStudy communityRating noShowCount')
      .populate('passengers.user', 'name email avatarUrl phone department yearOfStudy communityRating')
      .populate('waitlist.user', 'name avatarUrl department');

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }
    res.status(200).json({ ride });
  } catch (error) {
    next(error);
  }
};

// Calculate ETA and distance from driver coords to destination
exports.getRideEta = async (req, res, next) => {
  try {
    const { id } = req.params;
    const ride = await Ride.findById(id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    const driverLoc = getDriverLocation(id);

    let driverLat = req.query.lat ? parseFloat(req.query.lat) : (driverLoc?.coords?.latitude);
    let driverLng = req.query.lng ? parseFloat(req.query.lng) : (driverLoc?.coords?.longitude);

    const destLat = (typeof ride.to === 'object' && ride.to?.lat) ? ride.to.lat : 33.7680;
    const destLng = (typeof ride.to === 'object' && ride.to?.lng) ? ride.to.lng : 72.3650;

    if (!driverLat || !driverLng) {
      driverLat = (typeof ride.from === 'object' && ride.from?.lat) ? ride.from.lat : 33.7660;
      driverLng = (typeof ride.from === 'object' && ride.from?.lng) ? ride.from.lng : 72.3600;
    }

    // Haversine formula
    const R = 6371; // Earth radius in km
    const dLat = (destLat - driverLat) * Math.PI / 180;
    const dLng = (destLng - driverLng) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(driverLat * Math.PI / 180) * Math.cos(destLat * Math.PI / 180) *
              Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceKm = R * c;
    const distanceMeters = Math.round(distanceKm * 1000);

    // Speed estimate in campus/city traffic (~35 km/h)
    const durationMinutes = Math.max(1, Math.round((distanceKm / 35) * 60));
    const formattedDistance = distanceKm < 1 ? `${distanceMeters} m` : `${distanceKm.toFixed(1)} km`;
    const formattedEta = `${durationMinutes} min`;

    res.status(200).json({
      distanceKm: parseFloat(distanceKm.toFixed(2)),
      distanceMeters,
      durationMinutes,
      formattedDistance,
      formattedEta,
      isArrivingNow: distanceMeters < 300,
      driverCoords: { latitude: driverLat, longitude: driverLng },
      destinationCoords: { latitude: destLat, longitude: destLng },
      updatedAt: driverLoc?.updatedAt || Date.now()
    });
  } catch (error) {
    next(error);
  }
};

exports.updateRide = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: Only driver can edit this ride' });
    }

    const hasPassengers = ride.passengers.some(p => p.status === 'confirmed' || p.status === 'pending');
    const confirmedCount = ride.passengers.filter(p => p.status === 'confirmed').length;

    const { from, to, date, time, seats, fare, splitFare } = req.body;

    if (hasPassengers) {
      if (from || to || date || time) {
        return res.status(400).json({
          error: 'Cannot edit route or departure time once passengers have requested or joined. Please cancel and repost if details changed.'
        });
      }
      if (seats !== undefined && seats < confirmedCount) {
        return res.status(400).json({
          error: `Seats cannot be less than current confirmed passengers (${confirmedCount})`
        });
      }
    }

    if (seats !== undefined) {
      if (seats <= 0) {
        return res.status(400).json({ error: 'Seats must be greater than 0' });
      }
      const newAvailable = seats - confirmedCount;
      ride.seats = seats;
      ride.seatsAvailable = Math.max(0, newAvailable);
    }

    if (fare !== undefined) ride.fare = fare;
    if (splitFare !== undefined) ride.splitFare = splitFare;
    if (!hasPassengers) {
      if (from) ride.from = from;
      if (to) ride.to = to;
      if (date) ride.date = new Date(date);
      if (time) ride.time = time;
    }

    await ride.save();
    res.status(200).json({ message: 'Ride updated successfully', ride });
  } catch (error) {
    next(error);
  }
};

exports.deleteRide = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    ride.status = 'cancelled';
    ride.isActive = false;
    ride.isDeleted = true;

    clearDriverLocation(ride._id.toString());

    const passengerUserIds = [];
    ride.passengers.forEach(p => {
      if (p.status === 'confirmed' || p.status === 'pending') {
        passengerUserIds.push(p.user);
        p.status = 'cancelled';
      }
    });

    await ride.save();

    await RideRequest.updateMany(
      { ride: ride._id },
      { $set: { status: 'cancelled' } }
    );

    const fromAddr = ride.from?.address || (typeof ride.from === 'string' ? ride.from : 'Departure');
    const toAddr = ride.to?.address || (typeof ride.to === 'string' ? ride.to : 'Destination');
    for (const pUserId of passengerUserIds) {
      await createNotification({
        userId: pUserId,
        type: 'ride_cancelled',
        title: 'Ride Cancelled by Driver',
        body: `The ride from ${fromAddr} to ${toAddr} on ${new Date(ride.date).toLocaleDateString()} has been cancelled.`,
        refId: ride._id
      });
    }

    emitToRoom(`ride:${ride._id}`, 'ride:status_change', {
      rideId: ride._id,
      status: 'cancelled',
      message: 'Ride was cancelled by driver'
    });

    res.status(200).json({ message: 'Ride cancelled successfully' });
  } catch (error) {
    next(error);
  }
};

// Cancel entire recurring series
exports.cancelRecurringSeries = async (req, res, next) => {
  try {
    const { recurringGroupId } = req.params;
    if (!recurringGroupId) {
      return res.status(400).json({ error: 'Recurring group ID required' });
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const futureRides = await Ride.find({
      recurringGroupId,
      driver: req.user._id,
      date: { $gte: startOfToday },
      status: 'active'
    });

    if (futureRides.length === 0) {
      return res.status(404).json({ error: 'No active future occurrences found for this series' });
    }

    for (const r of futureRides) {
      r.status = 'cancelled';
      r.isActive = false;
      r.isDeleted = true;

      clearDriverLocation(r._id.toString());

      r.passengers.forEach(p => {
        if (p.status === 'confirmed' || p.status === 'pending') {
          p.status = 'cancelled';
          createNotification({
            userId: p.user,
            type: 'ride_cancelled',
            title: 'Recurring Ride Series Cancelled',
            body: `A scheduled ride on ${new Date(r.date).toLocaleDateString()} was cancelled.`,
            refId: r._id
          });
        }
      });

      await r.save();
      await RideRequest.updateMany({ ride: r._id }, { $set: { status: 'cancelled' } });
    }

    res.status(200).json({
      message: `Cancelled ${futureRides.length} future occurrences in the recurring series`,
      cancelledCount: futureRides.length
    });
  } catch (error) {
    next(error);
  }
};

exports.requestRide = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.status !== 'active') {
      return res.status(400).json({ error: `Cannot request a ride that is ${ride.status}` });
    }

    if (ride.driver.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot request your own ride' });
    }

    if (ride.seatsAvailable <= 0) {
      return res.status(400).json({
        error: 'No seats available',
        code: 'RIDE_FULL',
        canWaitlist: true
      });
    }

    // Critical Server-side Gender Preference Enforcement
    if (ride.genderPreference === 'same_gender_only') {
      const driverUser = await User.findById(ride.driver);
      const passengerUser = await User.findById(req.user._id);

      if (!passengerUser.gender || passengerUser.gender === 'unspecified') {
        return res.status(403).json({
          error: 'This ride is for same-gender passengers only. Please set your gender in your profile first.'
        });
      }

      if (!driverUser || !driverUser.gender || driverUser.gender === 'unspecified') {
        return res.status(403).json({
          error: 'Driver gender preference could not be verified.'
        });
      }

      if (passengerUser.gender !== driverUser.gender) {
        return res.status(403).json({
          error: `This ride is reserved for ${driverUser.gender} passengers only.`
        });
      }
    }

    const existing = await RideRequest.findOne({
      ride: ride._id,
      passenger: req.user._id,
      status: { $in: ['pending', 'confirmed', 'waitlisted'] }
    });

    if (existing) {
      return res.status(400).json({ error: `Ride request already ${existing.status}` });
    }

    const request = new RideRequest({
      ride: ride._id,
      passenger: req.user._id,
      status: 'pending'
    });
    await request.save();

    ride.passengers.push({ user: req.user._id, status: 'pending', requestedAt: new Date() });
    await ride.save();

    await createNotification({
      userId: ride.driver,
      type: 'ride_request',
      title: 'New Ride Request 🚗',
      body: `${req.user.name || 'A student'} requested a seat on your ride.`,
      refId: ride._id
    });

    // Send push notification to driver
    sendPushNotification(ride.driver, {
      title: 'New Ride Request 🚗',
      body: `${req.user.name || 'A student'} requested a seat on your ride.`,
      data: { rideId: ride._id, type: 'ride_request' }
    });

    res.status(201).json({ message: 'Ride requested successfully', request });
  } catch (error) {
    next(error);
  }
};

exports.joinWaitlist = async (req, res, next) => {
  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driver.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot join waitlist on your own ride' });
    }

    // Gender check for waitlist as well
    if (ride.genderPreference === 'same_gender_only') {
      const driverUser = await User.findById(ride.driver);
      const passengerUser = await User.findById(req.user._id);
      if (!passengerUser.gender || passengerUser.gender === 'unspecified' || passengerUser.gender !== driverUser?.gender) {
        return res.status(403).json({
          error: 'This ride is for same-gender passengers only.'
        });
      }
    }

    const existing = await RideRequest.findOne({
      ride: ride._id,
      passenger: req.user._id,
      status: { $in: ['pending', 'confirmed', 'waitlisted'] }
    });

    if (existing) {
      return res.status(400).json({ error: `You are already ${existing.status} on this ride` });
    }

    const request = new RideRequest({
      ride: ride._id,
      passenger: req.user._id,
      status: 'waitlisted'
    });
    await request.save();

    ride.waitlist.push({ user: req.user._id, joinedAt: new Date() });
    await ride.save();

    const position = ride.waitlist.length;

    res.status(201).json({
      message: 'Joined waitlist successfully',
      position,
      request
    });
  } catch (error) {
    next(error);
  }
};

// Passenger cancels their own request/spot
exports.cancelMyRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const ride = await Ride.findById(id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    const request = await RideRequest.findOne({
      ride: id,
      passenger: req.user._id,
      status: { $in: ['pending', 'confirmed', 'waitlisted'] }
    });

    if (!request) {
      return res.status(404).json({ error: 'Active request not found' });
    }

    const previousStatus = request.status;
    request.status = 'cancelled';
    await request.save();

    ride.passengers = ride.passengers.filter(p => p.user.toString() !== req.user._id.toString());
    ride.waitlist = ride.waitlist.filter(w => w.user.toString() !== req.user._id.toString());

    let promotedUser = null;

    if (previousStatus === 'confirmed') {
      ride.seatsAvailable += 1;

      if (ride.waitlist.length > 0) {
        const nextInLine = ride.waitlist.shift();
        promotedUser = nextInLine.user;

        await RideRequest.findOneAndUpdate(
          { ride: ride._id, passenger: promotedUser },
          { status: 'pending' }
        );

        ride.passengers.push({
          user: promotedUser,
          status: 'pending',
          requestedAt: new Date()
        });

        const fromAddr = ride.from?.address || (typeof ride.from === 'string' ? ride.from : 'Origin');
        const toAddr = ride.to?.address || (typeof ride.to === 'string' ? ride.to : 'Destination');

        await createNotification({
          userId: promotedUser,
          type: 'waitlist_promoted',
          title: 'Waitlist Spot Available! 🎉',
          body: `A seat opened up on the ride from ${fromAddr} to ${toAddr}. Your request is now pending driver approval.`,
          refId: ride._id
        });

        sendPushNotification(promotedUser, {
          title: 'Waitlist Spot Available! 🎉',
          body: `A seat opened up on the ride to ${toAddr}. You are now up for driver approval.`,
          data: { rideId: ride._id }
        });
      }

      await createNotification({
        userId: ride.driver,
        type: 'passenger_cancelled',
        title: 'Passenger Cancelled Seat',
        body: `${req.user.name || 'A passenger'} cancelled their confirmed seat.`,
        refId: ride._id
      });
    }

    await ride.save();
    res.status(200).json({ message: 'Request cancelled successfully', promotedUser });
  } catch (error) {
    next(error);
  }
};

// Driver manages passenger request (Accept / Reject) with atomic seat decrement
exports.manageRequestStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const { id, userId } = req.params;

    if (!['confirmed', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status update (must be confirmed or rejected)' });
    }

    const ride = await Ride.findById(id);
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only driver can manage requests' });
    }

    const request = await RideRequest.findOne({ ride: id, passenger: userId });
    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    if (status === 'confirmed') {
      const updatedRide = await Ride.findOneAndUpdate(
        {
          _id: id,
          driver: req.user._id,
          seatsAvailable: { $gt: 0 },
          'passengers.user': userId
        },
        {
          $inc: { seatsAvailable: -1 },
          $set: { 'passengers.$.status': 'confirmed' }
        },
        { new: true }
      );

      if (!updatedRide) {
        return res.status(400).json({ error: 'No seats available' });
      }

      request.status = 'confirmed';
      await request.save();

      await createNotification({
        userId,
        type: 'ride_confirmed',
        title: 'Ride Request Accepted! 🎉',
        body: `Your ride request has been confirmed by ${req.user.name || 'the driver'}.`,
        refId: id
      });

      sendPushNotification(userId, {
        title: 'Ride Request Accepted! 🎉',
        body: `Your ride request has been confirmed by ${req.user.name || 'the driver'}.`,
        data: { rideId: id, type: 'ride_confirmed' }
      });

      if (updatedRide.seatsAvailable === 0) {
        await createNotification({
          userId: req.user._id,
          type: 'ride_full',
          title: 'Your Ride is Now Full! 🚗🎉',
          body: 'All seats on your upcoming ride have been filled.',
          refId: id
        });
      }

      return res.status(200).json({ message: 'Request confirmed successfully', request, ride: updatedRide });
    }

    const wasConfirmed = request.status === 'confirmed';
    request.status = 'rejected';
    await request.save();

    const passIndex = ride.passengers.findIndex(p => p.user.toString() === userId.toString());
    if (passIndex !== -1) {
      ride.passengers[passIndex].status = 'rejected';
    }

    if (wasConfirmed) {
      ride.seatsAvailable += 1;
    }

    await ride.save();

    await createNotification({
      userId,
      type: 'ride_rejected',
      title: 'Ride Request Update',
      body: 'Your ride request was declined by the driver.',
      refId: id
    });

    sendPushNotification(userId, {
      title: 'Ride Request Update',
      body: 'Your ride request was declined by the driver.',
      data: { rideId: id, type: 'ride_rejected' }
    });

    res.status(200).json({ message: 'Request rejected', request });
  } catch (error) {
    next(error);
  }
};

// Driver updates live status (in_progress, completed)
exports.updateRideStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const { id } = req.params;

    if (!['in_progress', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid ride status transition' });
    }

    const ride = await Ride.findById(id).populate('passengers.user', 'name');
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driver.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only the driver can change the ride status' });
    }

    ride.status = status;
    await ride.save();

    if (status === 'completed' || status === 'cancelled') {
      clearDriverLocation(id);
    }

    emitToRoom(`ride:${id}`, 'ride:status_change', {
      rideId: id,
      status,
      timestamp: Date.now()
    });

    const confirmedPassengers = ride.passengers.filter(p => p.status === 'confirmed');
    const confirmedPassengerIds = confirmedPassengers.map(p => (p.user?._id || p.user).toString());

    if (status === 'in_progress') {
      for (const p of confirmedPassengers) {
        await createNotification({
          userId: p.user._id || p.user,
          type: 'ride_in_progress',
          title: 'Ride in Progress 🚗',
          body: 'Your ride has started! You can track the driver live on the map.',
          refId: id
        });
      }
      sendPushNotification(confirmedPassengerIds, {
        title: 'Ride in Progress 🚗',
        body: 'Your ride has started! Open the app to track live.',
        data: { rideId: id, status: 'in_progress' }
      });
    } else if (status === 'completed') {
      const allParticipantIds = [ride.driver.toString(), ...confirmedPassengerIds];
      for (const p of confirmedPassengers) {
        await createNotification({
          userId: p.user._id || p.user,
          type: 'ride_completed',
          title: 'Ride Completed! ⭐',
          body: 'You have arrived at your destination. Please rate your driver.',
          refId: id
        });
      }
      sendPushNotification(allParticipantIds, {
        title: 'Ride Completed! ⭐',
        body: 'You have arrived at your destination. Please rate your experience.',
        data: { rideId: id, status: 'completed' }
      });
    }

    res.status(200).json({ message: `Ride status updated to ${status}`, ride });
  } catch (error) {
    next(error);
  }
};

// Emergency SOS trigger in ride
exports.triggerRideSos = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { coords, details, emergencyContactAlerted } = req.body;

    const ride = await Ride.findById(id).populate('driver', 'name phone');
    if (!ride) {
      return res.status(404).json({ error: 'Ride not found.' });
    }

    // Create high-priority safety emergency report
    const report = new Report({
      reporter: req.user._id,
      type: 'safety_emergency',
      priority: 'emergency',
      module: 'rides',
      refId: ride._id,
      reason: details || `In-ride safety emergency SOS triggered by ${req.user.name || 'a passenger'}.`,
      status: 'pending',
      metadata: {
        coords: coords || null,
        emergencyContactAlerted: !!emergencyContactAlerted,
        vehicle: {
          model: ride.vehicleModel,
          color: ride.vehicleColor,
          plate: ride.plateNumber
        },
        driver: {
          id: ride.driver?._id || ride.driver,
          name: ride.driver?.name,
          phone: ride.driver?.phone
        },
        route: {
          from: ride.from,
          to: ride.to
        },
        triggeredAt: new Date()
      }
    });

    await report.save();

    // Broadcast urgent alert to ride room and admin room
    emitToRoom(`ride:${id}`, 'ride:emergency_alert', {
      rideId: id,
      reporterId: req.user._id,
      reporterName: req.user.name,
      coords,
      timestamp: Date.now()
    });

    emitToRoom('admin:alerts', 'admin:safety_emergency', {
      reportId: report._id,
      rideId: id,
      reporterName: req.user.name,
      coords,
      vehicle: {
        model: ride.vehicleModel,
        color: ride.vehicleColor,
        plate: ride.plateNumber
      },
      timestamp: Date.now()
    });

    // Send push notification to all admins
    await sendAdminEmergencyPush({
      userName: req.user.name,
      rideId: id,
      coords
    });

    res.status(201).json({
      message: 'Emergency alert dispatched to campus safety and administrators.',
      reportId: report._id
    });
  } catch (error) {
    next(error);
  }
};

exports.rateDriverOrPassenger = async (req, res, next) => {
  try {
    const { rating, comment, targetUserId, showedUp } = req.body;
    const rideId = req.params.id;

    if (!rating || rating < 1 || rating > 5 || !targetUserId) {
      return res.status(400).json({ error: 'Invalid rating details' });
    }

    const existing = await Review.findOne({
      author: req.user._id,
      refId: rideId,
      target: targetUserId
    });

    if (existing) {
      return res.status(409).json({ error: 'Already rated' });
    }

    const review = new Review({
      target: targetUserId,
      author: req.user._id,
      module: 'ride',
      refId: rideId,
      rating,
      comment,
      showedUp: showedUp !== undefined ? !!showedUp : true
    });

    await review.save();

    if (showedUp === false) {
      await User.findByIdAndUpdate(targetUserId, { $inc: { noShowCount: 1 } });
    }

    res.status(201).json({ message: 'Rating submitted successfully', review });
  } catch (error) {
    next(error);
  }
};

exports.getMyPostedRides = async (req, res, next) => {
  try {
    const rides = await Ride.find({ driver: req.user._id })
      .populate('passengers.user', 'name email avatarUrl phone department communityRating')
      .populate('waitlist.user', 'name avatarUrl department')
      .sort({ createdAt: -1 });

    res.status(200).json({ rides });
  } catch (error) {
    next(error);
  }
};

exports.getMyRequestedRides = async (req, res, next) => {
  try {
    const requests = await RideRequest.find({ passenger: req.user._id })
      .populate({
        path: 'ride',
        populate: { path: 'driver', select: 'name email avatarUrl phone department yearOfStudy communityRating noShowCount' }
      })
      .sort({ createdAt: -1 });

    res.status(200).json({ requests });
  } catch (error) {
    next(error);
  }
};
