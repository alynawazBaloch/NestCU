const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const FYPPost = require('../src/models/FYPPost');
const CodingQuestion = require('../src/models/CodingQuestion');
const CodingAnswer = require('../src/models/CodingAnswer');
const StudyResource = require('../src/models/StudyResource');
const StudyGroup = require('../src/models/StudyGroup');
const StudyGroupMessage = require('../src/models/StudyGroupMessage');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Academic Hub Security & Authorization Tests', () => {
  let tokenA, tokenB, tokenAdmin;
  let userA, userB, adminUser;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    // Create User A (Student)
    userA = new User({
      name: 'Student A',
      email: 'fa23-bcs-801@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '1st Year',
      role: 'student',
      verified: true
    });
    await userA.save();

    // Create User B (Student)
    userB = new User({
      name: 'Student B',
      email: 'fa23-bcs-802@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '2nd Year',
      role: 'student',
      verified: true
    });
    await userB.save();

    // Create Admin User
    adminUser = new User({
      name: 'Admin User',
      email: 'fa23-bcs-803@cuiatk.edu.pk', // Needs to pass regex too
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '4th Year',
      role: 'admin',
      verified: true
    });
    await adminUser.save();

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
    tokenAdmin = jwt.sign({ id: adminUser._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. POST /api/fyp without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/fyp', {
      data: {
        title: 'Algorithms FYP Idea',
        description: 'Detailing algorithmic implementations for final year project.',
        domains: ['Other']
      }
    });
    expect(res.status()).toBe(401);
  });

  test('2. POST /api/coding without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/coding', {
      data: {
        title: 'Why does this fail?',
        language: 'JavaScript',
        course: 'OOP'
      }
    });
    expect(res.status()).toBe(401);
  });

  test('3. POST /api/resources without auth returns 401', async ({ request }) => {
    const res = await request.post('/api/resources', {
      data: {
        title: 'Notes on DSA',
        courseCode: 'CS201',
        semester: 3,
        type: 'Notes',
        fileUrl: 'http://res.pdf',
        fileType: 'pdf'
      }
    });
    expect(res.status()).toBe(401);
  });

  test('4. User A cannot PUT /api/fyp/:userBFypId (403)', async ({ request }) => {
    const post = new FYPPost({
      author: userB._id,
      title: 'Brain waves analyzer',
      description: 'Detailing brain waves analysis for final year project.',
      domains: ['AI & ML']
    });
    await post.save();

    const res = await request.put(`/api/fyp/${post._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { title: 'Hacked Title' }
    });
    expect(res.status()).toBe(403);
  });

  test('5. User A cannot DELETE /api/fyp/:userBFypId (403)', async ({ request }) => {
    const post = new FYPPost({
      author: userB._id,
      title: 'Brain waves analyzer',
      description: 'Detailing brain waves analysis for final year project.',
      domains: ['AI & ML']
    });
    await post.save();

    const res = await request.delete(`/api/fyp/${post._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
  });

  test('6. Self-voting block: User A cannot vote on own FYP post (403)', async ({ request }) => {
    const post = new FYPPost({
      author: userA._id,
      title: 'Smart Parking system',
      description: 'Parking system automated description for final year project.',
      domains: ['IoT']
    });
    await post.save();

    const res = await request.post(`/api/fyp/${post._id}/vote`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { type: 'upvote' }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You cannot vote on your own post.');
  });

  test('7. Self-voting block: User A cannot upvote own answer (403)', async ({ request }) => {
    const question = new CodingQuestion({
      author: userB._id,
      title: 'How to write loops in JS?',
      language: 'JavaScript',
      course: 'OOP'
    });
    await question.save();

    const answer = new CodingAnswer({
      question: question._id,
      author: userA._id,
      text: 'This is a long answer with a code snippet describing javascript loops.'
    });
    await answer.save();

    const res = await request.post(`/api/coding/answer/${answer._id}/vote`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You cannot upvote your own answer.');
  });

  test('8. Solved updates: Only question author can mark an answer as solved (403 for others)', async ({ request }) => {
    const question = new CodingQuestion({
      author: userA._id,
      title: 'How to write loops in JS?',
      language: 'JavaScript',
      course: 'OOP'
    });
    await question.save();

    const answer = new CodingAnswer({
      question: question._id,
      author: userB._id,
      text: 'This is a long answer with a code snippet describing javascript loops.'
    });
    await answer.save();

    // User B tries to mark it as solved
    const res = await request.put(`/api/coding/${question._id}/solve/${answer._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Only question author can mark solved');
  });

  test('9. Admin-only actions: Student B cannot recommend a study resource (403)', async ({ request }) => {
    const resource = new StudyResource({
      uploader: userA._id,
      title: 'Physics Notes',
      courseCode: 'PH101',
      semester: 1,
      type: 'Notes',
      fileUrl: 'http://test.pdf',
      fileType: 'pdf'
    });
    await resource.save();

    const res = await request.put(`/api/admin/resources/${resource._id}/recommend`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { isRecommended: true }
    });
    expect(res.status()).toBe(403);
  });

  test('10. Admin-only actions: Student B cannot pin a study resource (403)', async ({ request }) => {
    const resource = new StudyResource({
      uploader: userA._id,
      title: 'Physics Notes',
      courseCode: 'PH101',
      semester: 1,
      type: 'Notes',
      fileUrl: 'http://test.pdf',
      fileType: 'pdf'
    });
    await resource.save();

    const res = await request.put(`/api/admin/posts/${resource._id}/pin`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { isPinned: true }
    });
    expect(res.status()).toBe(403);
  });

  test('11. Admin recommendation works: Admin user can recommend a resource (200)', async ({ request }) => {
    const resource = new StudyResource({
      uploader: userA._id,
      title: 'Physics Notes',
      courseCode: 'PH101',
      semester: 1,
      type: 'Notes',
      fileUrl: 'http://test.pdf',
      fileType: 'pdf'
    });
    await resource.save();

    const res = await request.put(`/api/admin/resources/${resource._id}/recommend`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { isRecommended: true }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.resource.isRecommended).toBe(true);
  });

  test('12. Admin pin works: Admin user can pin a resource (200)', async ({ request }) => {
    const resource = new StudyResource({
      uploader: userA._id,
      title: 'Physics Notes',
      courseCode: 'PH101',
      semester: 1,
      type: 'Notes',
      fileUrl: 'http://test.pdf',
      fileType: 'pdf'
    });
    await resource.save();

    const res = await request.put(`/api/admin/posts/${resource._id}/pin`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      data: { isPinned: true }
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.resource.isPinned).toBe(true);
  });

  test('13. Resource POST with a non-allowed file type is rejected (400)', async ({ request }) => {
    const res = await request.post('/api/resources', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        title: 'Disallowed Executable File',
        courseCode: 'CS101',
        semester: '1',
        type: 'Notes',
        file: {
          name: 'malicious.exe',
          mimeType: 'application/x-msdownload',
          buffer: Buffer.from('MZ...executable payload')
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/Invalid file type/i);
  });

  test('14. Resource POST with a file > 20MB is rejected (400)', async ({ request }) => {
    const bigBuffer = Buffer.alloc(21 * 1024 * 1024);
    const res = await request.post('/api/resources', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        title: 'Over 20MB Document File',
        courseCode: 'CS101',
        semester: '1',
        type: 'Notes',
        file: {
          name: 'huge.pdf',
          mimeType: 'application/pdf',
          buffer: bigBuffer
        }
      }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/File too large/i);
  });

  test('15. Resource fileUrl from the request body is ignored / rejected', async ({ request }) => {
    // Attempting to POST via JSON without multipart file is rejected
    const jsonRes = await request.post('/api/resources', {
      headers: { 
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json'
      },
      data: {
        title: 'Spoofed File URL Document',
        courseCode: 'CS101',
        semester: 1,
        type: 'Notes',
        fileUrl: 'https://malicious.com/malware.pdf'
      }
    });
    expect(jsonRes.status()).toBe(400);

    // Supplying fileUrl in multipart fields does not override server-derived Cloudinary URL
    const multiRes = await request.post('/api/resources', {
      headers: { Authorization: `Bearer ${tokenA}` },
      multipart: {
        title: 'Valid PDF with Body fileUrl',
        courseCode: 'CS101',
        semester: '1',
        type: 'Notes',
        fileUrl: 'https://malicious.com/spoofed.pdf',
        file: {
          name: 'notes.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('%PDF-1.4 test notes content')
        }
      }
    });
    expect(multiRes.status()).toBe(201);
    const multiBody = await multiRes.json();
    expect(multiBody.resource.fileUrl).not.toBe('https://malicious.com/spoofed.pdf');
    expect(multiBody.resource.fileUrl).toContain('cloudinary.com');
  });

  test('16. Non-owner cannot DELETE or PUT a resource (403)', async ({ request }) => {
    const resource = new StudyResource({
      uploader: userA._id,
      title: 'Operating Systems Slides',
      courseCode: 'CS301',
      semester: 3,
      type: 'Slides',
      fileUrl: 'https://res.cloudinary.com/nestcu/raw/upload/test.pdf',
      fileType: 'pdf'
    });
    await resource.save();

    // User B tries to PUT
    const putRes = await request.put(`/api/resources/${resource._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { title: 'Unauthorized Modification' }
    });
    expect(putRes.status()).toBe(403);

    // User B tries to DELETE
    const delRes = await request.delete(`/api/resources/${resource._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(delRes.status()).toBe(403);
  });

  test('17. Non-member cannot read or post study-group messages (403)', async ({ request }) => {
    const group = new StudyGroup({
      name: 'Algorithm Group User A',
      subject: 'Algorithms',
      courseCode: 'CS201',
      createdBy: userA._id,
      members: [userA._id]
    });
    await group.save();

    // User B (non-member) tries to read messages
    const getRes = await request.get(`/api/study-groups/${group._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    expect(getRes.status()).toBe(403);

    // User B (non-member) tries to post a message
    const postRes = await request.post(`/api/study-groups/${group._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Hello can I post here?' }
    });
    expect(postRes.status()).toBe(403);
  });

  test('18. Member can leave a study group; creator leaving transfers ownership', async ({ request }) => {
    const group = new StudyGroup({
      name: 'Discrete Math Group',
      subject: 'Discrete Math',
      courseCode: 'MATH101',
      createdBy: userA._id,
      members: [userA._id, userB._id]
    });
    await group.save();

    // User A (creator) leaves
    const leaveRes = await request.post(`/api/study-groups/${group._id}/leave`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(leaveRes.status()).toBe(200);

    // Verify ownership transferred to userB
    const updatedGroup = await StudyGroup.findById(group._id);
    expect(updatedGroup.createdBy.toString()).toBe(userB._id.toString());
    expect(updatedGroup.members.map(m => m.toString())).not.toContain(userA._id.toString());
    expect(updatedGroup.members.map(m => m.toString())).toContain(userB._id.toString());
  });

  test('19. solve with an answerId from a different question is rejected (400)', async ({ request }) => {
    const q1 = new CodingQuestion({
      author: userA._id,
      title: 'How to sort arrays in JavaScript?',
      language: 'JavaScript',
      course: 'DSA'
    });
    await q1.save();

    const q2 = new CodingQuestion({
      author: userA._id,
      title: 'How to reverse a string in Python?',
      language: 'Python',
      course: 'PF'
    });
    await q2.save();

    const a2 = new CodingAnswer({
      question: q2._id,
      author: userB._id,
      text: 'Use slice notation string[::-1] to reverse in Python.'
    });
    await a2.save();

    // User A attempts to solve Question 1 using Answer from Question 2
    const res = await request.put(`/api/coding/${q1._id}/solve/${a2._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Answer does not belong to this question');
  });

  test('20. User cannot upvote their own answer (403)', async ({ request }) => {
    const question = new CodingQuestion({
      author: userB._id,
      title: 'How to write recursions in C++?',
      language: 'C++',
      course: 'DSA'
    });
    await question.save();

    const answer = new CodingAnswer({
      question: question._id,
      author: userA._id,
      text: 'Here is the base case and recursive step explanation.'
    });
    await answer.save();

    const res = await request.post(`/api/coding/answer/${answer._id}/vote`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('You cannot upvote your own answer.');
  });

  test('21. Study-group messages paginate with ?before= and limit', async ({ request }) => {
    const group = new StudyGroup({
      name: 'Networking Study Hub',
      subject: 'Computer Networks',
      courseCode: 'CS401',
      createdBy: userA._id,
      members: [userA._id]
    });
    await group.save();

    // Post 5 messages sequentially
    for (let i = 1; i <= 5; i++) {
      const msgRes = await request.post(`/api/study-groups/${group._id}/messages`, {
        headers: { Authorization: `Bearer ${tokenA}` },
        data: { text: `Message number ${i}` }
      });
      expect(msgRes.status()).toBe(201);
    }

    // Page 1: limit=2
    const resPage1 = await request.get(`/api/study-groups/${group._id}/messages?limit=2`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resPage1.status()).toBe(200);
    const page1Data = await resPage1.json();
    expect(page1Data.messages.length).toBe(2);
    expect(page1Data.hasMore).toBe(true);
    expect(page1Data.messages[0].text).toBe('Message number 5');
    expect(page1Data.messages[1].text).toBe('Message number 4');

    // Page 2: ?before=<id of message 4>&limit=2
    const beforeId = page1Data.messages[1]._id;
    const resPage2 = await request.get(`/api/study-groups/${group._id}/messages?before=${beforeId}&limit=2`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    expect(resPage2.status()).toBe(200);
    const page2Data = await resPage2.json();
    expect(page2Data.messages.length).toBe(2);
    expect(page2Data.hasMore).toBe(true);
    expect(page2Data.messages[0].text).toBe('Message number 3');
    expect(page2Data.messages[1].text).toBe('Message number 2');
  });
});
