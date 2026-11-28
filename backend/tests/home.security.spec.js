const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const Hostel = require('../src/models/Hostel');
const Book = require('../src/models/Book');
const TechItem = require('../src/models/TechItem');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Home, Explore & Search Security Tests', () => {
  let tokenA;
  let userA;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    userA = await User.create({
      name: 'Listing Owner',
      email: 'fa23-bcs-801@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '3rd Year',
      role: 'student',
      verified: true
    });

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. GET /api/home/search safely escapes regex metacharacters without crashing', async ({ request }) => {
    await Book.create({
      seller: userA._id,
      title: 'C++ [2nd Ed.] (Special)?*',
      author: 'B. Stroustrup',
      condition: 'Good',
      price: 1200,
      status: 'available'
    });

    const malformedQueries = [
      '((((',
      '.*+?^${}()|[]\\',
      '[unclosed',
      'C++ [2nd Ed.] (Special)?*'
    ];

    for (const q of malformedQueries) {
      const res = await request.get(`/api/home/search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${tokenA}` }
      });
      expect(res.status()).toBe(200);
      const body = await res.json();
      expect(Array.isArray(body.books)).toBe(true);
      if (q === 'C++ [2nd Ed.] (Special)?*') {
        expect(body.books.length).toBe(1);
        expect(body.books[0].title).toBe('C++ [2nd Ed.] (Special)?*');
      }
    }
  });

  test('2. GET /api/home/recent-listings excludes seller/driver/owner email and private fields', async ({ request }) => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await Promise.all([
      Book.create({
        seller: userA._id,
        title: 'Clean Code',
        author: 'Robert Martin',
        condition: 'Good',
        price: 1500,
        status: 'available'
      }),
      TechItem.create({
        seller: userA._id,
        name: 'Mechanical Keyboard',
        category: 'Accessory',
        condition: 'Excellent',
        price: 6000,
        status: 'available'
      }),
      Ride.create({
        driver: userA._id,
        from: { name: 'Attock Chowk', address: 'Attock Chowk' },
        to: { name: 'CUI Campus', address: 'CUI Campus' },
        date: tomorrow,
        time: '08:00 AM',
        seats: 3,
        seatsAvailable: 3,
        fare: 150,
        status: 'active',
        isActive: true,
        isDeleted: false
      }),
      Hostel.create({
        owner: userA._id,
        name: 'Al-Noor Boys Hostel',
        address: 'Kamra Road, Attock',
        distanceFromCUI: 1.2,
        pricePerMonth: 8500,
        genderPolicy: 'male',
        description: 'Quiet study rooms near campus',
        status: 'approved',
        isActive: true,
        isDeleted: false
      })
    ]);

    const res = await request.get('/api/home/recent-listings', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.listings.length).toBe(4);

    for (const item of body.listings) {
      const actor = item.seller || item.driver || item.owner;
      expect(actor).toBeDefined();
      expect(actor.name).toBe('Listing Owner');
      expect(actor.email).toBeUndefined();
      expect(actor.passwordHash).toBeUndefined();
      expect(actor.phone).toBeUndefined();
    }
    expect(JSON.stringify(body)).not.toContain(userA.email);
  });

  test('3. GET /api/home/search excludes seller/driver/owner email and private fields', async ({ request }) => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await Promise.all([
      Book.create({
        seller: userA._id,
        title: 'Kamra Study Guide',
        author: 'A. Khan',
        condition: 'Good',
        price: 900,
        status: 'available'
      }),
      TechItem.create({
        seller: userA._id,
        name: 'Kamra Laptop Stand',
        category: 'Accessory',
        condition: 'Good',
        price: 2000,
        status: 'available'
      }),
      Ride.create({
        driver: userA._id,
        from: { name: 'Kamra Gate', address: 'Kamra Road' },
        to: { name: 'CUI Campus', address: 'CUI Attock' },
        date: tomorrow,
        time: '08:30 AM',
        seats: 2,
        seatsAvailable: 2,
        fare: 120,
        status: 'active',
        isActive: true,
        isDeleted: false
      }),
      Hostel.create({
        owner: userA._id,
        name: 'Kamra Scholars Hostel',
        address: 'Kamra Road, Attock',
        distanceFromCUI: 1.0,
        pricePerMonth: 9000,
        genderPolicy: 'male',
        description: 'Approved hostel on Kamra Road',
        status: 'approved',
        isActive: true,
        isDeleted: false
      })
    ]);

    const res = await request.get('/api/home/search?q=Kamra', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();

    expect(body.books.length).toBe(1);
    expect(body.tech.length).toBe(1);
    expect(body.rides.length).toBe(1);
    expect(body.hostels.length).toBe(1);

    for (const actor of [
      body.books[0].seller,
      body.tech[0].seller,
      body.rides[0].driver,
      body.hostels[0].owner
    ]) {
      expect(actor).toBeDefined();
      expect(actor.email).toBeUndefined();
      expect(actor.passwordHash).toBeUndefined();
    }
    expect(JSON.stringify(body)).not.toContain(userA.email);
  });
});
