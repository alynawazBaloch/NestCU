const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../src/models/User');
const Hostel = require('../src/models/Hostel');
const Report = require('../src/models/Report');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const Book = require('../src/models/Book');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Admin Control & Moderation Security Tests', () => {
  let tokenStudent, tokenAdmin;
  let studentUser, adminUser, targetUser;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    // Create student user
    studentUser = new User({
      name: 'Student User',
      email: 'fa23-bcs-701@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '1st Year',
      role: 'student',
      verified: true
    });
    await studentUser.save();

    // Create admin user
    adminUser = new User({
      name: 'Admin User',
      email: 'fa23-bcs-702@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '4th Year',
      role: 'admin',
      verified: true
    });
    await adminUser.save();

    // Create a target student user to suspend/ban
    targetUser = new User({
      name: 'Target User',
      email: 'fa23-bcs-703@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year',
      role: 'student',
      verified: true
    });
    await targetUser.save();

    tokenStudent = jwt.sign({ id: studentUser._id }, jwtSecret, { expiresIn: '15m' });
    tokenAdmin = jwt.sign({ id: adminUser._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. Student token cannot access GET /api/admin/stats (403)', async ({ request }) => {
    const res = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${tokenStudent}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('2. Student token cannot GET /api/admin/reports (403)', async ({ request }) => {
    const res = await request.get('/api/admin/reports', {
      headers: { Authorization: `Bearer ${tokenStudent}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('3. Student token cannot PUT /api/admin/users/:id/suspend (403)', async ({ request }) => {
    const res = await request.put(`/api/admin/users/${targetUser._id}/suspend`, {
      headers: { Authorization: `Bearer ${tokenStudent}` },
      data: { days: 3 }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('4. Student token cannot PUT /api/admin/users/:id/ban (403)', async ({ request }) => {
    const res = await request.put(`/api/admin/users/${targetUser._id}/ban`, {
      headers: { Authorization: `Bearer ${tokenStudent}` },
      data: { reason: 'Violation' }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('5. Admin token CAN GET /api/admin/stats (200)', async ({ request }) => {
    const res = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.totalUsers).toBeDefined();
  });

  test('6. Admin CAN approve pending hostel (200)', async ({ request }) => {
    const hostel = new Hostel({
      owner: targetUser._id,
      name: 'Central Plaza',
      address: 'Near Attock Bypass',
      description: 'A clean hostel near campus.',
      genderPolicy: 'male',
      pricePerMonth: 5500,
      distanceFromCUI: 1.5
    });
    await hostel.save();

    const res = await request.put(`/api/admin/hostels/${hostel._id}/approve`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.hostel.status).toBe('approved');
  });

  test('7. Admin CAN reject hostel with reason (200)', async ({ request }) => {
    const hostel = new Hostel({
      owner: targetUser._id,
      name: 'Central Plaza',
      address: 'Near Attock Bypass',
      description: 'A clean hostel near campus.',
      genderPolicy: 'male',
      pricePerMonth: 5500,
      distanceFromCUI: 1.5
    });
    await hostel.save();

    const res = await request.put(`/api/admin/hostels/${hostel._id}/reject`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'Invalid images provided.' }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.hostel.status).toBe('rejected');
  });

  test('8. Admin CAN suspend user account (200)', async ({ request }) => {
    const res = await request.put(`/api/admin/users/${targetUser._id}/suspend`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { days: 5, reason: 'Spamming marketplace.' }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.user.status).toBe('suspended');
  });

  test('9. Suspended user login attempt returns 403 with reason suspended', async ({ request }) => {
    // Manually suspend targetUser
    targetUser.status = 'suspended';
    targetUser.suspendedUntil = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    // Hash password so login can verify it if reached
    const bcrypt = require('bcrypt');
    targetUser.passwordHash = await bcrypt.hash('Password123!', 12);
    await targetUser.save();

    const res = await request.post('/api/auth/login', {
      data: {
        email: 'fa23-bcs-703@cuiatk.edu.pk',
        password: 'Password123!'
      }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.reason).toBe('suspended');
  });

  test('10. Banned user login attempt returns 403 with reason banned', async ({ request }) => {
    // Manually ban targetUser
    targetUser.status = 'banned';
    targetUser.banReason = 'Spamming and fraud.';
    const bcrypt = require('bcrypt');
    targetUser.passwordHash = await bcrypt.hash('Password123!', 12);
    await targetUser.save();

    const res = await request.post('/api/auth/login', {
      data: {
        email: 'fa23-bcs-703@cuiatk.edu.pk',
        password: 'Password123!'
      }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.reason).toBe('banned');
  });

  test('11. Admin cannot ban or suspend themselves or another admin (403)', async ({ request }) => {
    // Another admin user
    const adminUser2 = new User({
      name: 'Admin User 2',
      email: 'fa23-bcs-704@cuiatk.edu.pk',
      passwordHash: await bcrypt.hash('Password123!', 12),
      department: 'BCS',
      yearOfStudy: '4th Year',
      role: 'admin',
      verified: true
    });
    await adminUser2.save();

    // 1. Admin bans themselves
    const selfBan = await request.put(`/api/admin/users/${adminUser._id}/ban`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'Accidental self ban' }
    });
    expect(selfBan.status()).toBe(403);

    // 2. Admin suspends themselves
    const selfSuspend = await request.put(`/api/admin/users/${adminUser._id}/suspend`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { days: 3, reason: 'Accidental self suspend' }
    });
    expect(selfSuspend.status()).toBe(403);

    // 3. Admin bans another admin
    const otherAdminBan = await request.put(`/api/admin/users/${adminUser2._id}/ban`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'Dispute with another admin' }
    });
    expect(otherAdminBan.status()).toBe(403);

    // 4. Admin suspends another admin
    const otherAdminSuspend = await request.put(`/api/admin/users/${adminUser2._id}/suspend`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { days: 3, reason: 'Dispute with another admin' }
    });
    expect(otherAdminSuspend.status()).toBe(403);
  });

  test('12. Admin can reinstate a suspended or banned user; user can then log in (200)', async ({ request }) => {
    targetUser.passwordHash = await bcrypt.hash('Password123!', 12);
    targetUser.status = 'banned';
    targetUser.banReason = 'Temporary violation';
    await targetUser.save();

    // Admin reinstates user
    const resReinstate = await request.put(`/api/admin/users/${targetUser._id}/reinstate`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'Appeal accepted' }
    });
    expect(resReinstate.status()).toBe(200);

    const bodyReinstate = await resReinstate.json();
    expect(bodyReinstate.user.status).toBe('active');

    // Confirm notification was sent
    const notif = await Notification.findOne({ user: targetUser._id, type: 'user_reinstated' });
    expect(notif).toBeDefined();

    // Confirm user can now log in
    const resLogin = await request.post('/api/auth/login', {
      data: {
        email: 'fa23-bcs-703@cuiatk.edu.pk',
        password: 'Password123!'
      }
    });
    expect(resLogin.status()).toBe(200);
    const bodyLogin = await resLogin.json();
    expect(bodyLogin.user.status).toBe('active');
  });

  test('13. A timed suspension that has expired no longer blocks login', async ({ request }) => {
    targetUser.passwordHash = await bcrypt.hash('Password123!', 12);
    targetUser.status = 'suspended';
    // Expired suspension: ended 1 hour ago
    targetUser.suspendedUntil = new Date(Date.now() - 3600 * 1000);
    await targetUser.save();

    const resLogin = await request.post('/api/auth/login', {
      data: {
        email: 'fa23-bcs-703@cuiatk.edu.pk',
        password: 'Password123!'
      }
    });
    expect(resLogin.status()).toBe(200);

    // Verify DB was updated to active and suspendedUntil was cleared
    const updatedUser = await User.findById(targetUser._id);
    expect(updatedUser.status).toBe('active');
    expect(updatedUser.suspendedUntil).toBeNull();
  });

  test('14. Student cannot read GET /api/admin/audit-log (403)', async ({ request }) => {
    const res = await request.get('/api/admin/audit-log', {
      headers: { Authorization: `Bearer ${tokenStudent}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('15. Every admin action writes exactly one AuditLog entry', async ({ request }) => {
    const initialLogCount = await AuditLog.countDocuments();

    const hostel = new Hostel({
      owner: targetUser._id,
      name: 'Falcon Heights',
      address: 'City Center',
      description: 'Hostel rooms with wifi.',
      genderPolicy: 'male',
      pricePerMonth: 6000,
      distanceFromCUI: 2.0
    });
    await hostel.save();

    const res = await request.put(`/api/admin/hostels/${hostel._id}/approve`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(res.status()).toBe(200);

    const afterLogCount = await AuditLog.countDocuments();
    expect(afterLogCount).toBe(initialLogCount + 1);

    const latestLog = await AuditLog.findOne().sort({ createdAt: -1 });
    expect(latestLog.action).toBe('approve_hostel');
    expect(latestLog.admin.toString()).toBe(adminUser._id.toString());
    expect(latestLog.targetId.toString()).toBe(hostel._id.toString());
  });

  test('16. Resolving a report with remove_content soft-deletes the item and notifies the owner', async ({ request }) => {
    // Create reported book
    const book = new Book({
      seller: targetUser._id,
      title: 'Operating Systems Principles',
      author: 'Silberschatz',
      condition: 'Good',
      price: 1200
    });
    await book.save();

    // Create report
    const report = new Report({
      reporter: studentUser._id,
      type: 'listing',
      module: 'books',
      refId: book._id,
      reason: 'Inappropriate content in description'
    });
    await report.save();

    const res = await request.put(`/api/admin/reports/${report._id}/resolve`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: {
        action: 'remove_content',
        reason: 'Violated marketplace listing policy'
      }
    });
    expect(res.status()).toBe(200);

    // Verify book was soft-deleted (bypassing default find filter)
    const rawBook = await Book.collection.findOne({ _id: book._id });
    expect(rawBook.isDeleted).toBe(true);
    expect(rawBook.isActive).toBe(false);

    // Verify notification sent to targetUser (owner)
    const notif = await Notification.findOne({
      user: targetUser._id,
      type: 'content_removed'
    });
    expect(notif).toBeDefined();
    expect(notif.body).toContain('Violated marketplace listing policy');
  });

  test('17. Ban/reject/remove_content without a reason returns 400', async ({ request }) => {
    // 1. Ban without reason (empty or < 5 chars)
    const resBan = await request.put(`/api/admin/users/${targetUser._id}/ban`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'bad' } // < 5 chars
    });
    expect(resBan.status()).toBe(400);

    // 2. Reject hostel without reason
    const hostel = new Hostel({
      owner: targetUser._id,
      name: 'Sunrise Residency',
      address: 'Near Bypass',
      description: 'Hostel near campus.',
      genderPolicy: 'male',
      pricePerMonth: 5000,
      distanceFromCUI: 1.0
    });
    await hostel.save();

    const resReject = await request.put(`/api/admin/hostels/${hostel._id}/reject`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: '' }
    });
    expect(resReject.status()).toBe(400);

    // 3. Resolve report with remove_content without reason
    const report = new Report({
      reporter: studentUser._id,
      type: 'listing',
      module: 'hostels',
      refId: hostel._id,
      reason: 'Duplicate listing'
    });
    await report.save();

    const resRemove = await request.put(`/api/admin/reports/${report._id}/resolve`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { action: 'remove_content', reason: 'no' } // < 5 chars
    });
    expect(resRemove.status()).toBe(400);
  });

  test('18. Announcement creates notifications for the chosen audience only', async ({ request }) => {
    // Create additional students in different departments
    const bcsStudent2 = new User({
      name: 'BCS Student 2',
      email: 'fa23-bcs-705@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '1st Year',
      role: 'student',
      verified: true
    });
    await bcsStudent2.save();

    const bseStudent = new User({
      name: 'BSE Student',
      email: 'fa23-bse-706@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BSE',
      yearOfStudy: '2nd Year',
      role: 'student',
      verified: true
    });
    await bseStudent.save();

    const res = await request.post('/api/admin/announcements', {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: {
        title: 'BCS Department Seminar',
        body: 'Mandatory seminar for all BCS students this Friday.',
        audience: 'department',
        department: 'BCS'
      }
    });
    expect(res.status()).toBe(201);

    // BCS students should have notification
    const bcsNotif1 = await Notification.findOne({ user: studentUser._id, type: 'announcement' });
    const bcsNotif2 = await Notification.findOne({ user: bcsStudent2._id, type: 'announcement' });
    expect(bcsNotif1).toBeDefined();
    expect(bcsNotif2).toBeDefined();

    // BSE student should NOT have notification
    const bseNotif = await Notification.findOne({ user: bseStudent._id, type: 'announcement' });
    expect(bseNotif).toBeNull();
  });

  test('19. A demoted admin\'s existing token stops working on admin routes', async ({ request }) => {
    // Admin initially has access
    const check1 = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(check1.status()).toBe(200);

    // Demote admin in database to student
    await User.findByIdAndUpdate(adminUser._id, { role: 'student' });

    // Try accessing admin route with the existing JWT token
    const check2 = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(check2.status()).toBe(403);
    const body = await check2.json();
    expect(body.error).toBe('Only admins can perform this action');
  });

  test('20. Admin responses never include passwordHash / OTP / token fields', async ({ request }) => {
    // 1. GET /api/admin/users
    const resUsers = await request.get('/api/admin/users', {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(resUsers.status()).toBe(200);
    const bodyUsers = await resUsers.json();
    for (const u of bodyUsers.users) {
      expect(u.passwordHash).toBeUndefined();
      expect(u.refreshToken).toBeUndefined();
      expect(u.expoPushToken).toBeUndefined();
      expect(u.otp).toBeUndefined();
    }

    // 2. GET /api/admin/users/:id
    const resUser = await request.get(`/api/admin/users/${targetUser._id}`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(resUser.status()).toBe(200);
    const bodyUser = await resUser.json();
    expect(bodyUser.user.passwordHash).toBeUndefined();
    expect(bodyUser.user.refreshToken).toBeUndefined();
    expect(bodyUser.user.expoPushToken).toBeUndefined();
    expect(bodyUser.user.otp).toBeUndefined();

    // 3. Write an audit log and check GET /api/admin/audit-log
    await request.put(`/api/admin/users/${targetUser._id}/warn`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { reason: 'Test warning for audit check' }
    });

    const resAudit = await request.get('/api/admin/audit-log', {
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    });
    expect(resAudit.status()).toBe(200);
    const bodyAudit = await resAudit.json();
    expect(bodyAudit.logs.length).toBeGreaterThan(0);
    for (const log of bodyAudit.logs) {
      if (log.admin) {
        expect(log.admin.passwordHash).toBeUndefined();
        expect(log.admin.refreshToken).toBeUndefined();
        expect(log.admin.expoPushToken).toBeUndefined();
      }
    }
  });
});

