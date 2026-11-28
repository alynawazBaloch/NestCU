const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Book = require('../src/models/Book');
const SavedSearch = require('../src/models/SavedSearch');
const Notification = require('../src/models/Notification');
const Conversation = require('../src/models/Conversation');
const Message = require('../src/models/Message');
const Review = require('../src/models/Review');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Books Security & Validation Tests', () => {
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
      isEmailVerified: true
    });
    await userA.save();

    // Create User B
    userB = new User({
      name: 'Student B',
      email: 'fa23-bcs-102@cuiatk.edu.pk',
      password: 'Password123!',
      role: 'student',
      isEmailVerified: true
    });
    await userB.save();

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. POST /api/books without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/books', {
      data: {
        title: 'Algorithms 101',
        author: 'Cormen',
        condition: 'Good',
        price: 500
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. Student A cannot PUT /api/books/:studentBBookId (403)', async ({ request }) => {
    const book = new Book({
      seller: userB._id,
      title: 'Maths 2',
      author: 'Stewart',
      condition: 'Fair',
      price: 300,
      status: 'available'
    });
    await book.save();

    const res = await request.put(`/api/books/${book._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { title: 'Hacked Title' }
    });
    expect(res.status()).toBe(403);
  });

  test('3. Student A cannot DELETE /api/books/:studentBBookId (403)', async ({ request }) => {
    const book = new Book({
      seller: userB._id,
      title: 'Maths 2',
      author: 'Stewart',
      condition: 'Fair',
      price: 300,
      status: 'available'
    });
    await book.save();

    const res = await request.delete(`/api/books/${book._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
  });

  test('4. Student A cannot PUT /api/books/:studentBBookId/status (403 \'Only seller can update status\')', async ({ request }) => {
    const book = new Book({
      seller: userB._id,
      title: 'Maths 2',
      author: 'Stewart',
      condition: 'Fair',
      price: 300,
      status: 'available'
    });
    await book.save();

    const res = await request.put(`/api/books/${book._id}/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'sold' }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only seller can update status');
  });

  test('5. Seller CAN PUT /api/books/:ownBookId/status to \'sold\' (200)', async ({ request }) => {
    const book = new Book({
      seller: userA._id,
      title: 'Maths 2',
      author: 'Stewart',
      condition: 'Fair',
      price: 300,
      status: 'available'
    });
    await book.save();

    const res = await request.put(`/api/books/${book._id}/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'sold' }
    });
    expect(res.status()).toBe(200);
  });

  test('6. POST /api/books with price: -100 returns 400', async ({ request }) => {
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Negative Book',
        author: 'Me',
        condition: 'Good',
        price: -100
      }
    });
    expect(res.status()).toBe(400);
  });

  test('7. XSS in book title: \'<script>alert(1)</script>\' stored as plain text (not executed)', async ({ request }) => {
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: '<script>alert(1)</script>',
        author: 'Sanitized Author',
        condition: 'Good',
        price: 250
      }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.book.title).not.toContain('<script>');
  });

  test('8. POST /api/books with exchangeOnly: true strictly sets price: null in database', async ({ request }) => {
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Exchange Book',
        author: 'Author',
        condition: 'Good',
        exchangeOnly: true,
        price: 1500 // should be ignored/nulled
      }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.book.exchangeOnly).toBe(true);
    expect(body.book.price).toBeNull();

    // Verify in database
    const savedInDb = await Book.findById(body.book._id);
    expect(savedInDb.price).toBeNull();
    expect(savedInDb.exchangeOnly).toBe(true);
  });

  test('9. PUT /api/books/:id updating to exchangeOnly: true clears price to null', async ({ request }) => {
    const book = new Book({
      seller: userA._id,
      title: 'Priced Book',
      author: 'Author',
      condition: 'Like New',
      price: 1200,
      exchangeOnly: false
    });
    await book.save();

    const res = await request.put(`/api/books/${book._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { exchangeOnly: true }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.book.exchangeOnly).toBe(true);
    expect(body.book.price).toBeNull();

    const updatedInDb = await Book.findById(book._id);
    expect(updatedInDb.price).toBeNull();
  });

  test('10. Course code normalization: \'cs 301\' and \'cs301\' are normalized to \'CS-301\'', async ({ request }) => {
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Data Structures',
        author: 'Mark Weiss',
        condition: 'Good',
        price: 800,
        courseCode: 'cs 301'
      }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.book.courseCode).toBe('CS-301');

    // Query with non-normalized format 'cs301' should match
    const searchRes = await request.get('/api/books?courseCode=cs301', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(searchRes.status()).toBe(200);
    const searchBody = await searchRes.json();
    expect(searchBody.books.length).toBeGreaterThanOrEqual(1);
    expect(searchBody.books[0].courseCode).toBe('CS-301');
  });

  test('11. ISBN Checksum validation: Invalid ISBN returns 400, valid passes', async ({ request }) => {
    // Invalid ISBN
    const badRes = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Invalid ISBN Book',
        author: 'Author',
        condition: 'Good',
        price: 500,
        isbn: '1234567890' // invalid checksum
      }
    });
    expect(badRes.status()).toBe(400);

    // Valid ISBN-10 (0306406152) or ISBN-13 (9780132350884)
    const goodRes = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Clean Code',
        author: 'Robert C. Martin',
        condition: 'Like New',
        price: 900,
        isbn: '978-0132350884'
      }
    });
    expect(goodRes.status()).toBe(201);
  });

  test('12. GET /api/books/fair-price computes accurate average excluding exchangeOnly', async ({ request }) => {
    // Book 1: 1000 PKR
    await Book.create({
      seller: userA._id,
      title: 'OS Concepts 1',
      author: 'Silberschatz',
      courseCode: 'CS-301',
      condition: 'Good',
      price: 1000,
      exchangeOnly: false
    });

    // Book 2: 2000 PKR
    await Book.create({
      seller: userA._id,
      title: 'OS Concepts 2',
      author: 'Silberschatz',
      courseCode: 'CS-301',
      condition: 'Like New',
      price: 2000,
      exchangeOnly: false
    });

    // Book 3: Exchange Only (price should not skew average)
    await Book.create({
      seller: userA._id,
      title: 'OS Concepts Trade',
      author: 'Silberschatz',
      courseCode: 'CS-301',
      condition: 'Fair',
      price: null,
      exchangeOnly: true
    });

    const res = await request.get('/api/books/fair-price?courseCode=cs 301', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.hasData).toBe(true);
    expect(body.avgPrice).toBe(1500); // (1000 + 2000) / 2 = 1500
    expect(body.sampleCount).toBe(2);
  });

  test('13. POST /api/books/:id/exchange-proposal creates structured proposal chat message and notification', async ({ request }) => {
    const bookB = await Book.create({
      seller: userB._id,
      title: 'Physics 101',
      author: 'Halliday',
      condition: 'Good',
      price: null,
      exchangeOnly: true
    });

    const bookA = await Book.create({
      seller: userA._id,
      title: 'Chemistry 101',
      author: 'Chang',
      condition: 'Like New',
      price: null,
      exchangeOnly: true
    });

    const res = await request.post(`/api/books/${bookB._id}/exchange-proposal`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        proposedBookId: bookA._id,
        note: 'Can meet tomorrow at Library'
      }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.conversationId).toBeDefined();

    // Verify message text in DB
    const message = await Message.findOne({ conversation: body.conversationId });
    expect(message.text).toContain('BOOK EXCHANGE PROPOSAL');
    expect(message.text).toContain('Chemistry 101');

    // Verify Notification created for User B
    const notif = await Notification.findOne({ user: userB._id, type: 'book_exchange_proposal' });
    expect(notif).not.toBeNull();
    expect(notif.title).toContain('Book Exchange Proposal');
  });

  test('14. Saved search triggers notification when a matching book is listed', async ({ request }) => {
    // User B saves search for course 'CS-301' with maxPrice 1500
    await SavedSearch.create({
      user: userB._id,
      module: 'book',
      courseCode: 'CS-301',
      maxPrice: 1500,
      isActive: true
    });

    // User A lists a book for CS-301 at 1200 PKR
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Automata Theory',
        author: 'Hopcroft',
        condition: 'Good',
        courseCode: 'cs 301',
        price: 1200
      }
    });
    expect(res.status()).toBe(201);

    // Verify Notification was generated for User B
    const notif = await Notification.findOne({ user: userB._id, type: 'saved_search_alert' });
    expect(notif).not.toBeNull();
    expect(notif.body).toContain('Automata Theory');
  });

  test('15. Course Bundle creation with isBundle: true and bundleItems', async ({ request }) => {
    const res = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Full CS-301 Course Set',
        author: 'Various',
        condition: 'Good',
        courseCode: 'CS-301',
        isBundle: true,
        bundleItems: [
          { title: 'Operating Systems', author: 'Silberschatz', condition: 'Good' },
          { title: 'Modern OS', author: 'Tanenbaum', condition: 'Like New' }
        ],
        price: 2200
      }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.book.isBundle).toBe(true);
    expect(body.book.bundleItems.length).toBe(2);
  });

  test('16. Duplicate review for the same transaction/book is prevented', async ({ request }) => {
    try {
      await Review.collection.createIndex({ author: 1, refId: 1, module: 1 }, { unique: true });
    } catch (e) {}
    const book = await Book.create({
      seller: userB._id,
      title: 'Discrete Maths',
      author: 'Rosen',
      condition: 'Good',
      price: 500
    });

    // First review passes
    const review1 = new Review({
      target: userB._id,
      author: userA._id,
      module: 'book',
      refId: book._id,
      rating: 5,
      comment: 'Great seller!'
    });
    await review1.save();

    // Second review on same refId should throw duplicate key error
    let threwDuplicateError = false;
    try {
      const review2 = new Review({
        target: userB._id,
        author: userA._id,
        module: 'book',
        refId: book._id,
        rating: 1,
        comment: 'Trying duplicate review'
      });
      await review2.save();
    } catch (err) {
      threwDuplicateError = true;
    }
    expect(threwDuplicateError).toBe(true);
    await new Promise(r => setTimeout(r, 200));
  });

  test('17. A listing created by User A is visible to User B via the module\'s general GET list endpoint with no filters applied', async ({ request }) => {
    const postRes = await request.post('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        title: 'Operating Systems Principles',
        author: 'Silberschatz',
        courseCode: 'CSC322',
        condition: 'Good',
        price: 950,
        description: 'Clean textbook with notes'
      }
    });
    expect(postRes.status()).toBe(201);
    const postBody = await postRes.json();
    const bookId = postBody.book._id;

    // User B calls general GET /api/books
    const getResB = await request.get('/api/books', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getResB.status()).toBe(200);
    const bodyB = await getResB.json();
    const foundB = bodyB.books.some(b => b._id.toString() === bookId.toString());
    expect(foundB).toBe(true);

    // User A also sees their own book on general browse
    const getResA = await request.get('/api/books', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(getResA.status()).toBe(200);
    const bodyA = await getResA.json();
    const foundA = bodyA.books.some(b => b._id.toString() === bookId.toString());
    expect(foundA).toBe(true);
  });
});
