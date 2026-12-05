process.env.NODE_ENV = 'test';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env.test'), override: true });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const crypto = require('crypto');
const bcrypt = require('bcrypt');

const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const RideRequest = require('../src/models/RideRequest');
const Book = require('../src/models/Book');
const TechItem = require('../src/models/TechItem');
const Notification = require('../src/models/Notification');
const BannedEmail = require('../src/models/BannedEmail');
const AppConfig = require('../src/models/AppConfig');
const { clearDatabase, closeDB } = require('./helpers/data.helper');
const { createAppNotification } = require('../src/services/push.service');

test.describe('Profile, Settings & Notifications Deep-Dive Security Suite', () => {
  let userA, userB;
  let tokenA, tokenB;
  let jwtAccessSecret;
  let jwtRefreshSecret;

  test.beforeAll(async () => {
    jwtAccessSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
    jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || 'supersecretrefreshkey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    // Create User A
    const passwordHashA = await bcrypt.hash('Password123!', 10);
    userA = await User.create({
      name: 'Ali Khan',
      email: 'fa23-bcs-101@cuiatk.edu.pk',
      passwordHash: passwordHashA,
      department: 'BCS',
      yearOfStudy: '3rd Year',
      gender: 'male',
      phone: '0300-1234567',
      emergencyContactName: 'Father',
      emergencyContactPhone: '0300-7654321',
      expoPushToken: 'ExponentPushToken[userA_token_12345]',
      privacySettings: {
        showPhone: false,
        allowStrangerMessages: true,
        hideMessagePreviews: true
      },
      notificationSettings: {
        rideUpdates: true,
        newMessages: true,
        bookInquiries: true,
        techInquiries: true,
        academicActivity: true,
        announcements: true
      },
      role: 'student',
      status: 'active',
      verified: true,
      isEmailVerified: true,
      tokenVersion: 0
    });

    // Create User B
    const passwordHashB = await bcrypt.hash('Password123!', 10);
    userB = await User.create({
      name: 'Sara Ahmed',
      email: 'fa23-bcs-102@cuiatk.edu.pk',
      passwordHash: passwordHashB,
      department: 'BSE',
      yearOfStudy: '2nd Year',
      gender: 'female',
      phone: '0311-9876543',
      emergencyContactName: 'Mother',
      emergencyContactPhone: '0311-1234567',
      expoPushToken: 'ExponentPushToken[userB_token_67890]',
      privacySettings: {
        showPhone: true,
        allowStrangerMessages: true,
        hideMessagePreviews: false
      },
      notificationSettings: {
        rideUpdates: true,
        newMessages: true,
        bookInquiries: true,
        techInquiries: true,
        academicActivity: true,
        announcements: true
      },
      role: 'student',
      status: 'active',
      verified: true,
      isEmailVerified: true,
      tokenVersion: 0
    });

    tokenA = jwt.sign({ id: userA._id, tokenVersion: 0 }, jwtAccessSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id, tokenVersion: 0 }, jwtAccessSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. ❌ GET /api/profile/:id never returns email, privacySettings, gender, emergency contact or push token', async ({ request }) => {
    const res = await request.get(`/api/profile/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });

    expect(res.status()).toBe(200);
    const body = await res.json();

    // Verify public allowlist fields ARE present under body.user
    expect(body.user).toBeDefined();
    expect(body.user._id).toBe(userA._id.toString());
    expect(body.user.name).toBe('Ali Khan');
    expect(body.user.department).toBe('BCS');
    expect(body.user.yearOfStudy).toBe('3rd Year');

    // Strict privacy verification: NEVER leaked
    expect(body.user.email).toBeUndefined();
    expect(body.user.privacySettings).toBeUndefined();
    expect(body.user.gender).toBeUndefined();
    expect(body.user.emergencyContactName).toBeUndefined();
    expect(body.user.emergencyContactPhone).toBeUndefined();
    expect(body.user.expoPushToken).toBeUndefined();
    expect(body.user.role).toBeUndefined();
    expect(body.user.status).toBeUndefined();
    expect(body.user.tokenVersion).toBeUndefined();
    expect(body.email).toBeUndefined();
  });

  test('2. ✅ GET /api/profile/:id returns phone only when showPhone is true', async ({ request }) => {
    // When showPhone is false (User A has showPhone = false)
    const resPrivate = await request.get(`/api/profile/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(resPrivate.status()).toBe(200);
    const bodyPrivate = await resPrivate.json();
    expect(bodyPrivate.user.phone).toBeUndefined();

    // When showPhone is true (User B has showPhone = true)
    const resPublic = await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resPublic.status()).toBe(200);
    const bodyPublic = await resPublic.json();
    expect(bodyPublic.user.phone).toBe('0311-9876543');
  });

  test('3. ❌ PUT /api/profile/me ignores/rejects role, status, passwordHash, isDeleted (mass-assignment test)', async ({ request }) => {
    // Attempt privilege escalation: role -> admin
    const resRole = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { role: 'admin' }
    });
    expect(resRole.status()).toBe(400);

    // Attempt modifying status
    const resStatus = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { status: 'suspended' }
    });
    expect(resStatus.status()).toBe(400);

    // Attempt modifying passwordHash directly
    const resHash = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { passwordHash: 'injected_hash' }
    });
    expect(resHash.status()).toBe(400);

    // Attempt setting isDeleted directly
    const resDel = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { isDeleted: true }
    });
    expect(resDel.status()).toBe(400);

    // Verify DB integrity
    const freshUserA = await User.findById(userA._id);
    expect(freshUserA.role).toBe('student');
    expect(freshUserA.status).toBe('active');
    expect(freshUserA.isDeleted).toBe(false);
  });

  test('4. ❌ PUT /api/profile/me rejects a non-Cloudinary avatarUrl, bad phone format, invalid gender', async ({ request }) => {
    // 1. Non-Cloudinary avatar URL
    const resAvatar = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { avatarUrl: 'https://attacker.com/exploit.jpg' }
    });
    expect(resAvatar.status()).toBe(400);
    const bodyAvatar = await resAvatar.json();
    expect(bodyAvatar.error).toContain('Cloudinary');

    // 2. Bad Pakistani phone format
    const resPhone = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { phone: '042-9988776' } // landline format, not 03XX mobile
    });
    expect(resPhone.status()).toBe(400);
    const bodyPhone = await resPhone.json();
    expect(bodyPhone.error).toContain('Pakistani mobile');

    // 3. Invalid gender
    const resGender = await request.put('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { gender: 'alien' }
    });
    expect(resGender.status()).toBe(400);
    const bodyGender = await resGender.json();
    expect(bodyGender.error).toContain('gender');
  });

  test('5. ❌ DELETE /api/profile/me without the correct password returns 401/400', async ({ request }) => {
    // Missing password
    const resMissing = await request.delete('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {}
    });
    expect(resMissing.status()).toBe(400);

    // Wrong password
    const resWrong = await request.delete('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { password: 'WrongPassword999!' }
    });
    expect(resWrong.status()).toBe(401);

    // User must remain active in database
    const freshUserA = await User.findById(userA._id);
    expect(freshUserA.isDeleted).toBe(false);
    expect(freshUserA.email).toBe('fa23-bcs-101@cuiatk.edu.pk');
  });

  test('6. ✅ Deleting an account cancels its upcoming rides and notifies passengers', async ({ request }) => {
    // Create an active upcoming ride where User A is the driver and User B is a passenger
    const upcomingDate = new Date(Date.now() + 2 * 86400000);
    const ride = await Ride.create({
      driver: userA._id,
      from: { address: 'COMSATS Attock', lat: 33.766, lng: 72.36 },
      to: { address: 'Islamabad F-10', lat: 33.7, lng: 73.0 },
      date: upcomingDate,
      time: '10:00 AM',
      seats: 3,
      seatsAvailable: 2,
      fare: 350,
      status: 'active',
      passengers: [{ user: userB._id, status: 'confirmed' }],
      isDeleted: false
    });

    // User A successfully deletes account
    const resDelete = await request.delete('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { password: 'Password123!' }
    });
    expect(resDelete.status()).toBe(200);

    // 1. Verify upcoming ride was automatically cancelled
    const updatedRide = await Ride.findById(ride._id);
    expect(updatedRide.status).toBe('cancelled');

    // 2. Verify passenger (User B) received notification about ride cancellation
    const notification = await Notification.findOne({
      user: userB._id,
      module: 'rides'
    });
    expect(notification).not.toBeNull();
    expect(notification.title).toContain('Cancelled');
  });

  test('7. ✅ Deleting an account hides its listings and clears phone, gender, emergency contact, push token', async ({ request }) => {
    // Create a book and tech listing owned by User A
    const book = await Book.create({
      seller: userA._id,
      title: 'Introduction to Algorithms',
      author: 'Thomas H. Cormen',
      course: 'CSC301',
      price: 1200,
      condition: 'Good',
      status: 'available',
      isDeleted: false
    });

    const techItem = await TechItem.create({
      seller: userA._id,
      name: 'Scientific Calculator fx-991ES',
      category: 'Calculator',
      condition: 'Good',
      price: 2500,
      status: 'available',
      isDeleted: false
    });

    // Delete account
    const resDelete = await request.delete('/api/profile/me', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { password: 'Password123!' }
    });
    expect(resDelete.status()).toBe(200);

    // Listings must be hidden from normal find queries (returns null) and soft-deleted in DB
    const hiddenBook = await Book.findById(book._id);
    expect(hiddenBook).toBeNull();

    const rawBook = await Book.collection.findOne({ _id: book._id });
    expect(rawBook.isDeleted).toBe(true);
    expect(rawBook.status).toBe('unavailable');

    const hiddenTech = await TechItem.findById(techItem._id);
    expect(hiddenTech).toBeNull();

    const rawTech = await TechItem.collection.findOne({ _id: techItem._id });
    expect(rawTech.isDeleted).toBe(true);
    expect(rawTech.status).toBe('unavailable');

    // Personal identity fields must be cleared
    const rawUser = await User.collection.findOne({ _id: userA._id });
    expect(rawUser.isDeleted).toBe(true);
    expect(!rawUser.phone).toBe(true);
    expect(rawUser.gender === 'unspecified' || !rawUser.gender).toBe(true);
    expect(!rawUser.emergencyContactName).toBe(true);
    expect(!rawUser.emergencyContactPhone).toBe(true);
    expect(rawUser.expoPushToken).toBeNull();
    expect(rawUser.email).toContain('deleted-user-');
  });

  test('8. ❌ A banned user who deletes their account cannot register again with the same email', async ({ request }) => {
    // Mark User A as banned and store email hash in BannedEmail
    const emailToBan = 'fa23-bcs-101@cuiatk.edu.pk';
    const emailHash = crypto.createHash('sha256').update(emailToBan.toLowerCase().trim()).digest('hex');
    await BannedEmail.create({
      emailHash,
      reason: 'Harassment violations',
      bannedAt: new Date()
    });

    // Now attempt to re-register with that same email
    const resRegister = await request.post('/api/auth/register', {
      data: {
        email: emailToBan,
        name: 'Ali Khan',
        password: 'NewPassword123!',
        department: 'BCS',
        yearOfStudy: '3rd Year'
      }
    });

    expect(resRegister.status()).toBe(403);
    const body = await resRegister.json();
    expect(body.error).toContain('banned');
  });

  test('9. ✅ Changing the password invalidates other refresh tokens', async ({ request }) => {
    // Generate refresh token 1 for Device 1 with initial tokenVersion (0)
    const refreshToken1 = jwt.sign(
      { id: userA._id, tokenVersion: 0 },
      jwtRefreshSecret,
      { expiresIn: '7d' }
    );

    // Change password via Device 2
    const resChange = await request.put('/api/auth/change-password', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        currentPassword: 'Password123!',
        newPassword: 'BrandNewPassword123!'
      }
    });
    expect(resChange.status()).toBe(200);
    const changeBody = await resChange.json();
    const newRefreshToken = changeBody.refreshToken;
    expect(newRefreshToken).toBeDefined();

    // Verify Device 1's old refresh token is now rejected due to tokenVersion increment
    const resOldRefresh = await request.post('/api/auth/refresh-token', {
      data: { token: refreshToken1 }
    });
    expect(resOldRefresh.status()).toBe(401);
    const oldRefreshBody = await resOldRefresh.json();
    expect(oldRefreshBody.error).toContain('revoked');

    // Verify Device 2's new refresh token works smoothly
    const resNewRefresh = await request.post('/api/auth/refresh-token', {
      data: { token: newRefreshToken }
    });
    expect(resNewRefresh.status()).toBe(200);
    const newRefreshBody = await resNewRefresh.json();
    expect(newRefreshBody.accessToken).toBeDefined();
  });

  test('10. ❌ Notifications: user cannot read or delete another user\'s notification', async ({ request }) => {
    // Create a notification for User A
    const notifA = await Notification.create({
      user: userA._id,
      title: 'Private Ride Update',
      body: 'Your ride has a new request',
      type: 'ride_update',
      module: 'rides',
      isRead: false,
      isDeleted: false
    });

    // User B attempts to mark User A's notification as read
    const resRead = await request.put(`/api/notifications/${notifA._id}/read`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(resRead.status()).toBe(404);

    // User B attempts to delete User A's notification
    const resDelete = await request.delete(`/api/notifications/${notifA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(resDelete.status()).toBe(404);

    // Verify notification A remains intact and unread
    const freshNotif = await Notification.findById(notifA._id);
    expect(freshNotif.isRead).toBe(false);
    expect(freshNotif.isDeleted).toBe(false);
  });

  test('11. ✅ Notifications paginate (before/limit) and return unreadCount', async ({ request }) => {
    // Seed 25 notifications for User A
    const now = Date.now();
    const docs = [];
    for (let i = 0; i < 25; i++) {
      docs.push({
        user: userA._id,
        title: `Notification #${i + 1}`,
        body: `Test body for notification #${i + 1}`,
        type: 'system',
        module: 'general',
        isRead: false,
        isDeleted: false,
        createdAt: new Date(now - (25 - i) * 60000)
      });
    }
    await Notification.insertMany(docs);

    // 1. Verify GET /unread-count
    const resUnread = await request.get('/api/notifications/unread-count', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resUnread.status()).toBe(200);
    const unreadData = await resUnread.json();
    expect(unreadData.unreadCount).toBe(25);

    // 2. Fetch page 1 with limit=10
    const resPage1 = await request.get('/api/notifications?limit=10', {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resPage1.status()).toBe(200);
    const page1Data = await resPage1.json();
    expect(page1Data.notifications.length).toBe(10);
    expect(page1Data.hasMore).toBe(true);
    expect(page1Data.unreadCount).toBe(25);

    // 3. Fetch page 2 using cursor before=<last_id>
    const cursor = page1Data.notifications[9]._id;
    const resPage2 = await request.get(`/api/notifications?before=${cursor}&limit=10`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resPage2.status()).toBe(200);
    const page2Data = await resPage2.json();
    expect(page2Data.notifications.length).toBe(10);
    expect(page2Data.hasMore).toBe(true);

    // Ensure page 1 and page 2 items are disjoint
    const page1Ids = page1Data.notifications.map(n => n._id);
    const page2Ids = page2Data.notifications.map(n => n._id);
    const intersection = page1Ids.filter(id => page2Ids.includes(id));
    expect(intersection.length).toBe(0);
  });

  test('12. ✅ A disabled toggle suppresses that module\'s push/in-app notification (SOS and ban notices still arrive)', async ({ request }) => {
    // Disable rideUpdates for User A
    await User.findByIdAndUpdate(userA._id, {
      'notificationSettings.rideUpdates': false
    });

    // Attempt sending a ride update notification
    const suppressed = await createAppNotification({
      userId: userA._id,
      type: 'ride_passenger_joined',
      module: 'rides',
      title: 'New Passenger Joined',
      body: 'A student joined your ride',
      preferenceKey: 'rideUpdates'
    });
    expect(suppressed).toBeNull();

    // Verify no ride notification was saved in database
    const rideNotif = await Notification.findOne({
      user: userA._id,
      module: 'rides'
    });
    expect(rideNotif).toBeNull();

    // Send an emergency/system notice (bypasses preferenceKey)
    const emergencyNotice = await createAppNotification({
      userId: userA._id,
      type: 'sos_alert',
      module: 'admin',
      title: 'Campus Emergency Alert ⚠️',
      body: 'Severe weather advisory for campus',
      preferenceKey: null // Safety alert ignores toggles
    });
    expect(emergencyNotice).not.toBeNull();

    // Verify emergency notification WAS created in DB
    const emNotifInDb = await Notification.findOne({
      user: userA._id,
      type: 'sos_alert'
    });
    expect(emNotifInDb).not.toBeNull();
    expect(emNotifInDb.title).toContain('Emergency Alert');
  });

  test('13. ❌ A blocked user gets 404 on the blocker\'s public profile', async ({ request }) => {
    // User A blocks User B
    const resBlock = await request.post(`/api/profile/${userB._id}/block`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resBlock.status()).toBe(200);

    // 1. User B requests User A's profile -> 404
    const resBviewA = await request.get(`/api/profile/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(resBviewA.status()).toBe(404);

    // 2. User A requests User B's profile -> 404
    const resAviewB = await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resAviewB.status()).toBe(404);
  });

  test('14. ✅ Export returns only the caller\'s own data', async ({ request }) => {
    // Seed records for User A
    await Book.create({
      seller: userA._id,
      title: 'Data Structures with C++',
      author: 'Robert Lafore',
      course: 'CSC211',
      price: 800,
      condition: 'Good',
      status: 'available',
      isDeleted: false
    });

    await Ride.create({
      driver: userA._id,
      from: { address: 'Campus Gate 1', lat: 33.76, lng: 72.35 },
      to: { address: 'Attock City', lat: 33.77, lng: 72.36 },
      date: new Date(),
      time: '04:00 PM',
      seats: 2,
      seatsAvailable: 2,
      status: 'completed',
      isDeleted: false
    });

    // Seed records for User B (which should NOT appear in User A's export)
    await Book.create({
      seller: userB._id,
      title: 'Linear Algebra 5th Edition',
      author: 'Gilbert Strang',
      course: 'MTH201',
      price: 950,
      condition: 'Like New',
      status: 'available',
      isDeleted: false
    });

    // Call export endpoint with valid password
    const resExport = await request.post('/api/profile/export', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { password: 'Password123!' }
    });

    expect(resExport.status()).toBe(200);
    const data = await resExport.json();

    // Verify structure
    expect(data.user).toBeDefined();
    expect(data.user.email).toBe('fa23-bcs-101@cuiatk.edu.pk');
    expect(data.user.passwordHash).toBeUndefined();

    // Verify listings contain User A's book and NOT User B's book
    expect(data.listings.books.length).toBe(1);
    expect(data.listings.books[0].title).toBe('Data Structures with C++');
    const hasUserBBook = data.listings.books.some(b => b.title === 'Linear Algebra 5th Edition');
    expect(hasUserBBook).toBe(false);

    // Verify rides contains User A's completed ride
    expect(data.listings.rides.length).toBe(1);
  });

  test('15. ✅ PATCH /api/profile/preferences updates darkMode boolean and rejects invalid values', async ({ request }) => {
    const resInvalid = await request.patch('/api/profile/preferences', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { darkMode: 'yes' }
    });
    expect(resInvalid.status()).toBe(400);

    const resEnable = await request.patch('/api/profile/preferences', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { darkMode: true }
    });
    expect(resEnable.status()).toBe(200);
    const bodyEnable = await resEnable.json();
    expect(bodyEnable.darkMode).toBe(true);
    expect(bodyEnable.preferences?.darkMode).toBe(true);

    const freshUserAfterEnable = await User.findById(userA._id);
    expect(freshUserAfterEnable.preferences?.darkMode).toBe(true);

    const resDisable = await request.patch('/api/profile/preferences', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { darkMode: false }
    });
    expect(resDisable.status()).toBe(200);
    const bodyDisable = await resDisable.json();
    expect(bodyDisable.darkMode).toBe(false);
  });
});
