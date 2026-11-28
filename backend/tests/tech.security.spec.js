const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const TechItem = require('../src/models/TechItem');
const Notification = require('../src/models/Notification');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Tech Security & Validation Tests', () => {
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

  test('1. POST /api/tech without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/tech', {
      data: {
        name: 'HP Elitebook',
        category: 'Laptop',
        condition: 'Good',
        price: 45000
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. Student A cannot PUT/DELETE student B\'s tech listing (403)', async ({ request }) => {
    const tech = new TechItem({
      seller: userB._id,
      name: 'HP Elitebook B',
      category: 'Laptop',
      condition: 'Good',
      price: 45000,
      status: 'available'
    });
    await tech.save();

    // Try PUT
    const putRes = await request.put(`/api/tech/${tech._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { name: 'A Hacked Tech' }
    });
    expect(putRes.status()).toBe(403);

    // Try DELETE
    const delRes = await request.delete(`/api/tech/${tech._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(delRes.status()).toBe(403);
  });

  test('3. Upload file with .exe extension rejected (400)', async ({ request }) => {
    const exeContent = Buffer.from('fake exe content');
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        name: 'Harmful Exe Item',
        category: 'Laptop',
        condition: 'Good',
        price: '20000',
        description: 'Testing invalid files',
        photos: {
          name: 'malware.exe',
          mimeType: 'application/x-msdownload',
          buffer: exeContent
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid file type');
  });

  test('3b. Upload a .exe disguised/renamed as .jpg rejected (400)', async ({ request }) => {
    // DOS/PE executable signature: MZ
    const disguisedExeContent = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00');
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        name: 'Disguised Malware Item',
        category: 'Laptop',
        condition: 'Good',
        price: '20000',
        description: 'Testing disguised exe file',
        photos: {
          name: 'harmless_image.jpg',
          mimeType: 'image/jpeg',
          buffer: disguisedExeContent
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid file type');
  });

  test('4. POST /api/tech with price: 0 returns 400 \'Price must be greater than 0\'', async ({ request }) => {
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Free Tech Item',
        category: 'Laptop',
        condition: 'Good',
        price: 0
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Price must be greater than 0');
  });

  test('5. Seller CAN mark own tech item as sold (200)', async ({ request }) => {
    const tech = new TechItem({
      seller: userA._id,
      name: 'HP Elitebook A',
      category: 'Laptop',
      condition: 'Good',
      price: 45000,
      status: 'available'
    });
    await tech.save();

    const res = await request.put(`/api/tech/${tech._id}/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'sold' }
    });
    expect(res.status()).toBe(200);
  });

  test('6. Image upload > 5MB rejected (400)', async ({ request }) => {
    const largeBuffer = Buffer.alloc(6 * 1024 * 1024); // 6MB file
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        name: 'Huge Tech Item',
        category: 'Laptop',
        condition: 'Good',
        price: '20000',
        description: 'Testing large image upload',
        photos: {
          name: 'large.jpg',
          mimeType: 'image/jpeg',
          buffer: largeBuffer
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('File too large');
  });

  test('7. Create tech item with category-specific specs and verification checklist succeeds (201)', async ({ request }) => {
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'MacBook Air M2 16GB RAM',
        category: 'Laptop',
        condition: 'Excellent',
        price: 240000,
        description: 'Near mint condition, original charger included',
        specs: {
          brand: 'Apple',
          processor: 'Apple M2 8-core CPU',
          ram: 16,
          storage: '512GB SSD',
          screenSize: '13.6 inch',
          batteryHealth: 94,
          yearOfPurchase: 2023
        },
        hasReceipt: true,
        hasWarranty: true,
        warrantyUntil: 'Dec 2025',
        workingConditionChecklist: {
          bootsProperly: true,
          batteryHoldsCharge: true,
          screenHealthy: true,
          keyboardFunctional: true,
          portsWorking: true
        }
      }
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.techItem.specs.brand).toBe('Apple');
    expect(body.techItem.specs.ram).toBe(16);
    expect(body.techItem.hasWarranty).toBe(true);
    expect(body.techItem.workingConditionChecklist.bootsProperly).toBe(true);
  });

  test('8. Spec validation: invalid RAM value (negative or 0) rejected (400)', async ({ request }) => {
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Invalid RAM Laptop',
        category: 'Laptop',
        condition: 'Good',
        price: 50000,
        specs: {
          brand: 'Dell',
          ram: -8
        }
      }
    });

    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Invalid RAM value');
  });

  test('9. Spec-based filtering returns only matching tech items', async ({ request }) => {
    // Item 1: 16GB RAM Dell
    await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Dell XPS 15 16GB',
        category: 'Laptop',
        condition: 'Excellent',
        price: 150000,
        specs: { brand: 'Dell', ram: 16, storage: '512GB SSD' }
      }
    });

    // Item 2: 8GB RAM HP
    await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'HP Pavilion 8GB',
        category: 'Laptop',
        condition: 'Good',
        price: 80000,
        specs: { brand: 'HP', ram: 8, storage: '256GB SSD' }
      }
    });

    // Filter by minRam: 16
    const filterRes = await request.get('/api/tech?minRam=16', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(filterRes.status()).toBe(200);
    const filterBody = await filterRes.json();
    expect(filterBody.techItems.length).toBe(1);
    expect(filterBody.techItems[0].name).toBe('Dell XPS 15 16GB');
  });

  test('10. Wishlist toggle: POST /api/tech/:id/save toggles save state and GET /api/tech/saved retrieves item', async ({ request }) => {
    const createRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Casio fx-991EX',
        category: 'Calculator',
        condition: 'Excellent',
        price: 4500,
        specs: { brand: 'Casio', model: 'fx-991EX' }
      }
    });
    const { techItem } = await createRes.json();

    // User B saves the item
    const saveRes = await request.post(`/api/tech/${techItem._id}/save`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(saveRes.status()).toBe(200);
    const saveBody = await saveRes.json();
    expect(saveBody.isSaved).toBe(true);

    // User B fetches saved items
    const getSavedRes = await request.get('/api/tech/saved', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getSavedRes.status()).toBe(200);
    const getSavedBody = await getSavedRes.json();
    expect(getSavedBody.savedTech.some(t => t._id === techItem._id)).toBe(true);
  });

  test('11. Price-drop alert: reducing price notifies wishlist watchers; equal/higher price does not', async ({ request }) => {
    // 1. User A lists a tech item at 50,000
    const createRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Lenovo ThinkPad T480',
        category: 'Laptop',
        condition: 'Good',
        price: 50000,
        specs: { brand: 'Lenovo', ram: 16 }
      }
    });
    const { techItem } = await createRes.json();

    // 2. User B saves the item to wishlist
    await request.post(`/api/tech/${techItem._id}/save`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });

    // 3. User A updates description without changing price -> should NOT generate notification
    await request.put(`/api/tech/${techItem._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { description: 'Updated notes only', price: 50000 }
    });

    let notifs = await Notification.find({ user: userB._id, type: 'price_drop' });
    expect(notifs.length).toBe(0);

    // 4. User A lowers price to 45,000 -> MUST create price_drop notification for User B
    const priceDropRes = await request.put(`/api/tech/${techItem._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { price: 45000 }
    });
    expect(priceDropRes.status()).toBe(200);

    notifs = await Notification.find({ user: userB._id, type: 'price_drop' });
    expect(notifs.length).toBe(1);
    expect(notifs[0].title).toContain('Price Drop');
    expect(notifs[0].body).toContain('45000');
  });

  test('12. Bundle/lot listings: created with isBundle: true and bundleItems array', async ({ request }) => {
    const res = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Desk Setup Accessory Bundle',
        category: 'Accessory',
        condition: 'Good',
        price: 12000,
        isBundle: true,
        bundleItems: ['Logitech MX Master 3', 'Laptop Cooling Stand', 'Type-C Hub']
      }
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.techItem.isBundle).toBe(true);
    expect(body.techItem.bundleItems.length).toBe(3);
    expect(body.techItem.bundleItems).toContain('Logitech MX Master 3');
  });

  test('13. A listing created by User A is visible to User B via the module\'s general GET list endpoint with no filters applied', async ({ request }) => {
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Dell XPS 15 9520',
        category: 'Laptop',
        condition: 'Excellent',
        price: 180000,
        description: 'Excellent condition laptop'
      }
    });
    expect(postRes.status()).toBe(201);
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User B calls general GET /api/tech
    const getResB = await request.get('/api/tech', {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getResB.status()).toBe(200);
    const bodyB = await getResB.json();
    const foundB = bodyB.techItems.some(item => item._id.toString() === itemId.toString());
    expect(foundB).toBe(true);

    // User A also sees their own item on general browse
    const getResA = await request.get('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(getResA.status()).toBe(200);
    const bodyA = await getResA.json();
    const foundA = bodyA.techItems.some(item => item._id.toString() === itemId.toString());
    expect(foundA).toBe(true);
  });

  test('14. Seller cannot make an offer on their own tech item (400)', async ({ request }) => {
    // User A posts tech item
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'iPad Pro 11 M2',
        category: 'Tablet',
        condition: 'Excellent',
        price: 150000
      }
    });
    expect(postRes.status()).toBe(201);
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User A tries to make an offer on own item
    const offerRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { amount: 140000 }
    });
    expect(offerRes.status()).toBe(400);
  });

  test('15. Non-seller cannot accept/decline/counter an offer on an item they don\'t own (403)', async ({ request }) => {
    // User A posts item
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Casio fx-991EX Calculator',
        category: 'Calculator',
        condition: 'Good',
        price: 4500
      }
    });
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User B makes an offer
    const offerRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { amount: 4000 }
    });
    expect(offerRes.status()).toBe(201);
    const offerBody = await offerRes.json();
    const offerId = offerBody.offer._id;

    // User B (the buyer, not the seller) tries to accept/counter the pending offer
    const acceptRes = await request.put(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { action: 'accept' }
    });
    expect(acceptRes.status()).toBe(403);

    const counterRes = await request.put(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { action: 'counter', counterAmount: 4200 }
    });
    expect(counterRes.status()).toBe(403);
  });

  test('16. Buyer cannot withdraw an offer that isn\'t theirs, or one that\'s no longer pending (403/400)', async ({ request }) => {
    // User A posts item
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'MacBook Air M1',
        category: 'Laptop',
        condition: 'Good',
        price: 120000
      }
    });
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User B makes offer
    const offerRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { amount: 110000 }
    });
    const offerId = (await offerRes.json()).offer._id;

    // User A (seller, not buyer) tries to withdraw User B's offer -> 403
    const unauthorizedWithdraw = await request.delete(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(unauthorizedWithdraw.status()).toBe(403);

    // User A accepts the offer
    const acceptRes = await request.put(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { action: 'accept' }
    });
    expect(acceptRes.status()).toBe(200);

    // User B tries to withdraw now accepted offer -> 400
    const invalidWithdraw = await request.delete(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(invalidWithdraw.status()).toBe(400);
  });

  test('17. Seller CAN accept a pending offer (200)', async ({ request }) => {
    // User A posts item
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Sony WH-1000XM4',
        category: 'Accessory',
        condition: 'Excellent',
        price: 45000
      }
    });
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User B makes offer
    const offerRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { amount: 42000, message: 'Can pick up from campus library today' }
    });
    expect(offerRes.status()).toBe(201);
    const offerBody = await offerRes.json();
    const offerId = offerBody.offer._id;
    expect(offerBody.conversationId).toBeDefined();

    // User A accepts the offer
    const acceptRes = await request.put(`/api/tech/${itemId}/offers/${offerId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { action: 'accept' }
    });
    expect(acceptRes.status()).toBe(200);
    const acceptBody = await acceptRes.json();
    expect(acceptBody.offer.status).toBe('accepted');
  });

  test('18. Negative or zero offer amount rejected (400)', async ({ request }) => {
    // User A posts item
    const postRes = await request.post('/api/tech', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        name: 'Kindle Paperwhite',
        category: 'Other',
        condition: 'Good',
        price: 15000
      }
    });
    const postBody = await postRes.json();
    const itemId = postBody.techItem._id;

    // User B tries 0 offer
    const zeroRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { amount: 0 }
    });
    expect(zeroRes.status()).toBe(400);

    // User B tries negative offer
    const negRes = await request.post(`/api/tech/${itemId}/offers`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { amount: -500 }
    });
    expect(negRes.status()).toBe(400);
  });
});
