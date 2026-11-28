const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Hostel = require('../src/models/Hostel');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Hostels Security & Validation Tests', () => {
  let tokenA, tokenB;
  let userA, userB;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    // Create User A
    userA = new User({
      name: 'Student A',
      email: 'fa23-bcs-101@cuiatk.edu.pk',
      password: 'Password123!',
      role: 'student',
      verified: true,
      isEmailVerified: true
    });
    await userA.save();

    // Create User B
    userB = new User({
      name: 'Student B',
      email: 'fa23-bcs-102@cuiatk.edu.pk',
      password: 'Password123!',
      role: 'student',
      verified: true,
      isEmailVerified: true
    });
    await userB.save();

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. POST /api/hostels without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/hostels', {
      data: {
        name: 'Royal Hostel',
        address: 'Attock City',
        distanceFromCUI: 2,
        pricePerMonth: 6000,
        genderPolicy: 'male',
        description: 'Excellent living standard with wifi'
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. Student A cannot PUT /api/hostels/:studentBHostelId (403)', async ({ request }) => {
    const hostel = new Hostel({
      owner: userB._id,
      name: 'B Hostel',
      address: 'Attock City',
      distanceFromCUI: 1.5,
      pricePerMonth: 5000,
      genderPolicy: 'male',
      description: 'Standard rooms',
      status: 'approved'
    });
    await hostel.save();

    const res = await request.put(`/api/hostels/${hostel._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { name: 'A Hack Name' }
    });
    expect(res.status()).toBe(403);
  });

  test('3. Student A cannot DELETE /api/hostels/:studentBHostelId (403)', async ({ request }) => {
    const hostel = new Hostel({
      owner: userB._id,
      name: 'B Hostel',
      address: 'Attock City',
      distanceFromCUI: 1.5,
      pricePerMonth: 5000,
      genderPolicy: 'male',
      description: 'Standard rooms',
      status: 'approved'
    });
    await hostel.save();

    const res = await request.delete(`/api/hostels/${hostel._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
  });

  test('4. GET /api/hostels does not return listings with status=\'pending\' (pending invisible to public)', async ({ request }) => {
    const pendingHostel = new Hostel({
      owner: userB._id,
      name: 'Pending Hostel',
      address: 'Attock City',
      distanceFromCUI: 1.5,
      pricePerMonth: 5000,
      genderPolicy: 'male',
      description: 'Standard rooms',
      status: 'pending' // pending
    });
    await pendingHostel.save();

    const res = await request.get('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    const found = body.hostels.find(h => h.name === 'Pending Hostel');
    expect(found).toBeUndefined();
  });

  test('5. GET /api/hostels DOES return listings with status=\'approved\'', async ({ request }) => {
    const approvedHostel = new Hostel({
      owner: userB._id,
      name: 'Approved Hostel',
      address: 'Attock City',
      distanceFromCUI: 1.5,
      pricePerMonth: 5000,
      genderPolicy: 'male',
      description: 'Standard rooms',
      status: 'approved' // approved
    });
    await approvedHostel.save();

    const res = await request.get('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    const found = body.hostels.find(h => h.name === 'Approved Hostel');
    expect(found).toBeDefined();
  });

  test('6. POST /api/hostels with pricePerMonth: -500 returns 400', async ({ request }) => {
    const res = await request.post('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Invalid Price Hostel',
        address: 'Attock City',
        distanceFromCUI: 1.5,
        pricePerMonth: -500,
        genderPolicy: 'male',
        description: 'Standard rooms with invalid negative price'
      }
    });
    expect(res.status()).toBe(400);
  });

  test('7. Upload image with MIME type \'application/javascript\' returns 400 \'Invalid file type\'', async ({ request }) => {
    const jsContent = Buffer.from('console.log("malicious xss");');
    const res = await request.post('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        name: 'Violent JS Hostel',
        address: 'Attock City',
        distanceFromCUI: '1.5',
        pricePerMonth: '5000',
        genderPolicy: 'male',
        description: 'A standard hostel with invalid upload files to verify filters',
        photos: {
          name: 'malicious.js',
          mimeType: 'application/javascript',
          buffer: jsContent
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid file type');
  });

  test('8. Upload image larger than 5MB returns 400 \'File too large\'', async ({ request }) => {
    const largeBuffer = Buffer.alloc(6 * 1024 * 1024); // 6MB file
    const res = await request.post('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        name: 'Huge Image Hostel',
        address: 'Attock City',
        distanceFromCUI: '1.5',
        pricePerMonth: '5000',
        genderPolicy: 'male',
        description: 'A standard hostel with invalid upload files to verify filters',
        photos: {
          name: 'huge.jpg',
          mimeType: 'image/jpeg',
          buffer: largeBuffer
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('File too large');
  });

  test('9. Newly created hostel starts as pending and becomes visible to User B only after approval', async ({ request }) => {
    const postRes = await request.post('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Sunrise Deluxe Boys Hostel',
        address: 'Near COMSATS Gate 2, Attock',
        distanceFromCUI: 0.5,
        pricePerMonth: 7500,
        genderPolicy: 'male',
        description: 'Brand new hostel with all amenities included',
        amenities: ['WiFi', 'Backup Generator', 'Attached Bath']
      }
    });
    expect(postRes.status()).toBe(201);
    const postBody = await postRes.json();
    const hostelId = postBody.hostel._id;
    expect(postBody.hostel.status).toBe('pending');

    // User B calls general GET /api/hostels while it is pending - should NOT see it
    const getResB1 = await request.get('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getResB1.status()).toBe(200);
    const bodyB1 = await getResB1.json();
    expect(bodyB1.hostels.some(h => h._id.toString() === hostelId.toString())).toBe(false);

    // Admin approves the hostel
    await Hostel.findByIdAndUpdate(hostelId, { status: 'approved' });

    // Now User B calls GET /api/hostels - should see it
    const getResB2 = await request.get('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getResB2.status()).toBe(200);
    const bodyB2 = await getResB2.json();
    expect(bodyB2.hostels.some(h => h._id.toString() === hostelId.toString())).toBe(true);

    // User A also sees their approved hostel
    const getResA = await request.get('/api/hostels', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(getResA.status()).toBe(200);
    const bodyA = await getResA.json();
    expect(bodyA.hostels.some(h => h._id.toString() === hostelId.toString())).toBe(true);
  });

  test('10. Home feed (GET /api/home/recent-listings) never includes a pending hostel', async ({ request }) => {
    // 1. Create a pending hostel
    const pendingHostel = new Hostel({
      owner: userB._id,
      name: 'Unverified Scam Hostel Under Review',
      address: 'Kamra Road, Attock',
      distanceFromCUI: 2.0,
      pricePerMonth: 4000,
      genderPolicy: 'male',
      description: 'Pending admin review with fake photos',
      status: 'pending'
    });
    await pendingHostel.save();

    // 2. Create an approved hostel
    const approvedHostel = new Hostel({
      owner: userB._id,
      name: 'Verified Safe Boys Hostel',
      address: 'Main Campus Road, Attock',
      distanceFromCUI: 0.8,
      pricePerMonth: 9000,
      genderPolicy: 'male',
      description: 'Fully inspected and approved by campus administration',
      status: 'approved'
    });
    await approvedHostel.save();

    // Query Home feed
    const res = await request.get('/api/home/recent-listings', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    const listings = body.listings || [];

    const foundPending = listings.find(l => l.name === 'Unverified Scam Hostel Under Review' || (l.id && l.id.toString() === pendingHostel._id.toString()));
    const foundApproved = listings.find(l => l.name === 'Verified Safe Boys Hostel' || (l.id && l.id.toString() === approvedHostel._id.toString()));

    expect(foundPending).toBeUndefined();
    expect(foundApproved).toBeDefined();
  });
});
