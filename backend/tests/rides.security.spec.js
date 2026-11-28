process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.test'), override: true });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const RideRequest = require('../src/models/RideRequest');
const Review = require('../src/models/Review');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Rides Security & Validation Tests', () => {
  let tokenA, tokenB;
  let userA, userB;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    const users = await User.create([
      {
        name: 'Student A',
        email: 'fa23-bcs-101@cuiatk.edu.pk',
        password: 'Password123!',
        role: 'student',
        verified: true,
        isEmailVerified: true
      },
      {
        name: 'Student B',
        email: 'fa23-bcs-102@cuiatk.edu.pk',
        password: 'Password123!',
        role: 'student',
        verified: true,
        isEmailVerified: true
      }
    ]);

    userA = users[0];
    userB = users[1];

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. POST /api/rides without auth token returns 401', async ({ request }) => {
    const res = await request.post('/api/rides', {
      data: {
        from: 'COMSATS Attock',
        to: 'Kamra',
        date: '2026-09-01',
        time: '09:00 AM',
        seats: 2,
        fare: 100
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. Student A cannot PUT /api/rides/:studentBRideId (403 Forbidden)', async ({ request }) => {
    const ride = new Ride({
      driver: userB._id,
      from: { address: 'COMSATS Attock', lat: 33.766, lng: 72.36 },
      to: { address: 'Hazro', lat: 33.768, lng: 72.365 },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200
    });
    await ride.save();

    const res = await request.put(`/api/rides/${ride._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { seats: 1 }
    });
    expect(res.status()).toBe(403);
  });

  test('3. Student A cannot DELETE /api/rides/:studentBRideId (403)', async ({ request }) => {
    const ride = new Ride({
      driver: userB._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200
    });
    await ride.save();

    const res = await request.delete(`/api/rides/${ride._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
  });

  test('4. Driver cannot POST /api/rides/:ownRideId/request (400 \'Cannot request your own ride\')', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200
    });
    await ride.save();

    const res = await request.post(`/api/rides/${ride._id}/request`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Cannot request your own ride');
  });

  test('5. Passenger cannot PUT /api/rides/:id/request/:userId (403 \'Only driver can manage requests\')', async ({ request }) => {
    const ride = new Ride({
      driver: userB._id,
      from: { address: 'COMSATS Attock', lat: 33.766, lng: 72.36 },
      to: { address: 'Hazro', lat: 33.768, lng: 72.365 },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200,
      passengers: [{ user: userA._id, status: 'pending' }]
    });
    await ride.save();

    const reqRide = new RideRequest({
      ride: ride._id,
      passenger: userA._id,
      status: 'pending'
    });
    await reqRide.save();

    const res = await request.put(`/api/rides/${ride._id}/request/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'confirmed' }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only driver can manage requests');
  });

  test('6. Driver CAN PUT /api/rides/:ownRideId/request/:passengerId to accept (200)', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: { address: 'COMSATS Attock', lat: 33.766, lng: 72.36 },
      to: { address: 'Hazro', lat: 33.768, lng: 72.365 },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200,
      passengers: [{ user: userB._id, status: 'pending' }]
    });
    await ride.save();

    const reqRide = new RideRequest({
      ride: ride._id,
      passenger: userB._id,
      status: 'pending'
    });
    await reqRide.save();

    // Driver (user A) confirms request from passenger B (userB)
    const res = await request.put(`/api/rides/${ride._id}/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'confirmed' }
    });
    expect(res.status()).toBe(200);
  });

  test('7. POST /api/rides with seats: -1 returns 400 validation error', async ({ request }) => {
    const res = await request.post('/api/rides', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        from: 'COMSATS Attock',
        to: 'Kamra',
        date: '2026-09-01',
        time: '09:00 AM',
        seats: -1,
        fare: 100
      }
    });
    expect(res.status()).toBe(400);
  });

  test('8. POST /api/rides with date in the past returns 400 validation error', async ({ request }) => {
    const res = await request.post('/api/rides', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        from: 'COMSATS Attock',
        to: 'Kamra',
        date: '2020-01-01',
        time: '09:00 AM',
        seats: 2,
        fare: 100
      }
    });
    expect(res.status()).toBe(400);
  });

  test('9. POST /api/rides/:id/rate twice for same ride-partner returns 409 \'Already rated\'', async ({ request }) => {
    const ride = new Ride({
      driver: userB._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 200
    });
    await ride.save();

    // First rate
    await request.post(`/api/rides/${ride._id}/rate`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { rating: 5, comment: 'Great driver', targetUserId: userB._id }
    });

    // Second rate
    const res = await request.post(`/api/rides/${ride._id}/rate`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { rating: 4, comment: 'Nice', targetUserId: userB._id }
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('Already rated');
  });

  test('10. Requesting a ride that is full (0 seats) returns 400 \'No seats available\'', async ({ request }) => {
    const ride = new Ride({
      driver: userB._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 0, // No seats
      fare: 200
    });
    await ride.save();

    const res = await request.post(`/api/rides/${ride._id}/request`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('No seats available');
  });

  test('11. Driver cannot confirm passenger if seats reach 0 (atomic decrement protection)', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 1,
      seatsAvailable: 0, // Already 0 seats
      fare: 100,
      passengers: [{ user: userB._id, status: 'pending' }]
    });
    await ride.save();

    const reqRide = new RideRequest({
      ride: ride._id,
      passenger: userB._id,
      status: 'pending'
    });
    await reqRide.save();

    const res = await request.put(`/api/rides/${ride._id}/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'confirmed' }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('No seats available');
  });

  test('12. Waitlist joining and auto-promotion when a confirmed passenger cancels', async ({ request }) => {
    const userC = new User({
      name: 'Student C',
      email: 'fa23-bcs-103@cuiatk.edu.pk',
      password: 'Password123!',
      role: 'student',
      verified: true,
      isEmailVerified: true
    });
    await userC.save();
    const tokenC = jwt.sign({ id: userC._id }, jwtSecret, { expiresIn: '15m' });

    // Ride with 1 seat, already confirmed to User B
    const ride = new Ride({
      driver: userA._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 1,
      seatsAvailable: 0,
      fare: 100,
      passengers: [{ user: userB._id, status: 'confirmed' }]
    });
    await ride.save();

    const reqB = new RideRequest({
      ride: ride._id,
      passenger: userB._id,
      status: 'confirmed'
    });
    await reqB.save();

    // User C joins waitlist
    const waitlistRes = await request.post(`/api/rides/${ride._id}/waitlist`, {
      headers: { Authorization: `Bearer ${tokenC}` }
    });
    expect(waitlistRes.status()).toBe(201);
    const waitlistBody = await waitlistRes.json();
    expect(waitlistBody.position).toBe(1);

    // User B cancels their confirmed spot
    const cancelRes = await request.delete(`/api/rides/${ride._id}/request`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(cancelRes.status()).toBe(200);

    // Verify User C is automatically promoted to pending
    const reqCCheck = await RideRequest.findOne({ ride: ride._id, passenger: userC._id });
    expect(reqCCheck.status).toBe('pending');
  });

  test('13. Recurring ride series creation and bulk series cancellation', async ({ request }) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const createRes = await request.post('/api/rides', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        from: 'COMSATS Attock Main Gate',
        to: 'Kamra Cantt',
        date: todayStr,
        time: '08:30 AM',
        seats: 3,
        fare: 150,
        recurringType: 'weekdays',
        vehicleModel: 'Toyota Corolla',
        vehicleColor: 'White',
        plateNumber: 'ATK-1234'
      }
    });
    expect(createRes.status()).toBe(201);
    const createBody = await createRes.json();
    expect(createBody.recurringGroupId).toBeDefined();
    expect(createBody.recurringCount).toBeGreaterThan(1);

    // Cancel all future occurrences in series
    const cancelSeriesRes = await request.delete(`/api/rides/series/${createBody.recurringGroupId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(cancelSeriesRes.status()).toBe(200);
    const cancelBody = await cancelSeriesRes.json();
    expect(cancelBody.cancelledCount).toBe(createBody.recurringCount);
  });

  test('14. Bidirectional rating with showedUp: false increments target user noShowCount', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 2,
      seatsAvailable: 1,
      fare: 100
    });
    await ride.save();

    // Driver rates passenger as a no-show
    const rateRes = await request.post(`/api/rides/${ride._id}/rate`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        rating: 1,
        comment: 'Passenger did not arrive at pickup point',
        targetUserId: userB._id,
        showedUp: false
      }
    });
    expect(rateRes.status()).toBe(201);

    // Verify userB noShowCount incremented
    const updatedUserB = await User.findById(userB._id);
    expect(updatedUserB.noShowCount).toBe(1);
  });

  test('15. Cannot modify route or departure time once passengers exist', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: 'COMSATS Attock',
      to: 'Hazro',
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 2,
      seatsAvailable: 1,
      fare: 100,
      passengers: [{ user: userB._id, status: 'confirmed' }]
    });
    await ride.save();

    const editRes = await request.put(`/api/rides/${ride._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { from: 'New Origin City' }
    });
    expect(editRes.status()).toBe(400);
    const body = await editRes.json();
    expect(body.error).toContain('Cannot edit route or departure time once passengers have requested or joined');
  });

  test('16. Ride posted by User A with today\'s date is visible to User B via GET /api/rides with no filters applied', async ({ request }) => {
    const todayStr = new Date().toISOString().split('T')[0];

    // User A posts a ride for today
    const postRes = await request.post('/api/rides', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        from: 'COMSATS Attock Main Gate',
        to: 'Kamra Cantt',
        date: todayStr,
        time: '04:30 PM',
        seats: 3,
        fare: 100,
        vehicleModel: 'Honda Civic',
        vehicleColor: 'Silver',
        plateNumber: 'ISB-9988'
      }
    });
    expect(postRes.status()).toBe(201);
    const postBody = await postRes.json();
    const rideId = postBody.ride._id;

    // 1. User B calls GET /api/rides with NO filters applied
    const listNoFiltersRes = await request.get('/api/rides', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(listNoFiltersRes.status()).toBe(200);
    const noFiltersBody = await listNoFiltersRes.json();
    const foundInNoFilters = noFiltersBody.rides.some(r => r._id.toString() === rideId.toString());
    expect(foundInNoFilters).toBe(true);

    // 2. User B calls GET /api/rides?exclude=me (Find a Ride screen) -> visible to User B
    const listUserBRes = await request.get('/api/rides?exclude=me', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(listUserBRes.status()).toBe(200);
    const userBBody = await listUserBRes.json();
    const foundForUserB = userBBody.rides.some(r => r._id.toString() === rideId.toString());
    expect(foundForUserB).toBe(true);

    // 3. User A calls GET /api/rides?exclude=me (User A is the driver) -> properly EXCLUDED from Find a Ride
    const listUserARes = await request.get('/api/rides?exclude=me', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(listUserARes.status()).toBe(200);
    const userABody = await listUserARes.json();
    const foundForUserA = userABody.rides.some(r => r._id.toString() === rideId.toString());
    expect(foundForUserA).toBe(false); // Excluded for self

    // 4. User A checks "My Rides -> As Driver" -> visible to User A
    const myPostedRes = await request.get('/api/rides/my/posted', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(myPostedRes.status()).toBe(200);
    const myPostedBody = await myPostedRes.json();
    const foundInMyPosted = myPostedBody.rides.some(r => r._id.toString() === rideId.toString());
    expect(foundInMyPosted).toBe(true);
  });

  test('17. GET /api/rides/:id/eta returns calculated distance and estimated duration', async ({ request }) => {
    const ride = new Ride({
      driver: userA._id,
      from: { address: 'COMSATS Attock', lat: 33.766, lng: 72.36 },
      to: { address: 'Kamra Cantt', lat: 33.768, lng: 72.40 },
      date: new Date('2026-09-01'),
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 150
    });
    await ride.save();

    const etaRes = await request.get(`/api/rides/${ride._id}/eta?lat=33.766&lng=72.36`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(etaRes.status()).toBe(200);
    const etaBody = await etaRes.json();
    expect(etaBody.distanceKm).toBeGreaterThan(0);
    expect(etaBody.durationMinutes).toBeGreaterThan(0);
    expect(etaBody.formattedDistance).toBeDefined();
    expect(etaBody.formattedEta).toBeDefined();
  });
});
