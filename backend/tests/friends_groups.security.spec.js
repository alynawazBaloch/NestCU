const { test, expect } = require('@playwright/test');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');
const { clearDatabase, closeDB } = require('./helpers/data.helper');

test.describe('NestCU Social Directory, Friend Requests & Group Chat Security Tests', () => {
  let tokenA, tokenB, tokenC;
  let userA, userB, userC;
  let jwtSecret;

  test.beforeAll(async () => {
    jwtSecret = process.env.JWT_ACCESS_SECRET || 'supersecretaccesskey12345!@#';
  });

  test.beforeEach(async () => {
    await clearDatabase();

    userA = new User({
      name: 'Ali Nawaz',
      email: 'fa23-bcs-029@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '3rd Year',
      role: 'student',
      verified: true,
    });
    await userA.save();

    userB = new User({
      name: 'Muhammad Shahryr',
      email: 'fa23-bcs-014@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      yearOfStudy: '3rd Year',
      role: 'student',
      verified: true,
    });
    await userB.save();

    userC = new User({
      name: 'Sara Khan',
      email: 'fa22-bse-088@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BSE',
      yearOfStudy: '4th Year',
      role: 'student',
      verified: true,
    });
    await userC.save();

    tokenA = jwt.sign({ id: userA._id }, jwtSecret, { expiresIn: '15m' });
    tokenB = jwt.sign({ id: userB._id }, jwtSecret, { expiresIn: '15m' });
    tokenC = jwt.sign({ id: userC._id }, jwtSecret, { expiresIn: '15m' });
  });

  test.afterAll(async () => {
    await closeDB();
  });

  test('1. Roll Number auto-extracted & default directory lists all active students sorted alphabetically + Roll No. search', async ({ request }) => {
    expect(userA.rollNumber).toBe('FA23-BCS-029');

    // Default listing without q returns all active users (sorted alphabetically by name) excluding requester
    const allRes = await request.get('/api/friends/search', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(allRes.status()).toBe(200);
    const allBody = await allRes.json();
    expect(allBody.total).toBe(2);
    expect(allBody.users.map((u) => u.name)).toEqual(['Muhammad Shahryr', 'Sara Khan']);

    const res = await request.get('/api/friends/search?q=fa23-bcs-014', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.users.length).toBe(1);
    expect(body.users[0].name).toBe('Muhammad Shahryr');
    expect(body.users[0].rollNumber).toBe('FA23-BCS-014');
    expect(body.users[0].friendshipStatus).toBe('none');
  });

  test('2. Full Friend Request lifecycle: send -> incoming/outgoing -> accept -> friends -> unfriend', async ({ request }) => {
    // A sends friend request to B
    const sendRes = await request.post(`/api/friends/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(sendRes.status()).toBe(201);
    const sendBody = await sendRes.json();
    expect(sendBody.status).toBe('outgoing_pending');
    const requestId = sendBody.requestId;

    // A cannot accept B's incoming request (only B can)
    const forbidAccept = await request.post(`/api/friends/accept/${requestId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(forbidAccept.status()).toBe(403);

    // B sees incoming request and accepts
    const listB = await request.get('/api/friends', {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(listB.status()).toBe(200);
    const listBBody = await listB.json();
    expect(listBBody.incomingRequests.length).toBe(1);
    expect(listBBody.incomingRequests[0].user.rollNumber).toBe('FA23-BCS-029');

    const acceptRes = await request.post(`/api/friends/accept/${requestId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(acceptRes.status()).toBe(200);

    // Both A and B appear in each other's friends list
    const friendsA = await (await request.get('/api/friends', { headers: { Authorization: `Bearer ${tokenA}` } })).json();
    expect(friendsA.friends.map((f) => f._id)).toContain(userB._id.toString());

    // Unfriend removes from both lists
    const unfriendRes = await request.delete(`/api/friends/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(unfriendRes.status()).toBe(200);

    const friendsAfter = await (await request.get('/api/friends', { headers: { Authorization: `Bearer ${tokenB}` } })).json();
    expect(friendsAfter.friends.length).toBe(0);
  });

  test('3. Reverse pending request auto-accepts & cancel works', async ({ request }) => {
    const r1 = await request.post(`/api/friends/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const { requestId } = await r1.json();

    // B sends request to A -> auto-accepts
    const r2 = await request.post(`/api/friends/request/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(r2.status()).toBe(200);
    const r2Body = await r2.json();
    expect(r2Body.status).toBe('friends');
    expect(r2Body.autoAccepted).toBe(true);

    // A sends to C and cancels
    const r3 = await request.post(`/api/friends/request/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const r3Body = await r3.json();
    const cancelRes = await request.delete(`/api/friends/request/${r3Body.requestId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(cancelRes.status()).toBe(200);
    expect(requestId).toBeTruthy();
  });

  test('4. Friends-only group invites (403 non-friend), accept/reject/cancel, WhatsApp-style settings, admin controls & creator-only delete', async ({ request }) => {
    // Non-friend invite is strictly rejected with 403
    const nonFriendCreate = await request.post('/api/conversations/groups', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        groupName: 'Unauthorized Group',
        memberIds: [userB._id],
      },
    });
    expect(nonFriendCreate.status()).toBe(403);

    // Make A & B friends, and A & C friends
    const frAB = await (await request.post(`/api/friends/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    await request.post(`/api/friends/accept/${frAB.requestId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    const frAC = await (await request.post(`/api/friends/request/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    await request.post(`/api/friends/accept/${frAC.requestId}`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });

    // A creates group inviting friend B -> only A is participant initially
    const createRes = await request.post('/api/conversations/groups', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        groupName: 'FYP Squad',
        groupDescription: 'Final year project coordination',
        memberIds: [userB._id],
        onlyAdminsCanMessage: false,
      },
    });
    expect(createRes.status()).toBe(201);
    const { conversation: group } = await createRes.json();
    expect(group.isGroup).toBe(true);
    expect(group.groupName).toBe('FYP Squad');
    expect(group.participants.length).toBe(1);
    expect(group.pendingInvites.length).toBe(1);

    // B sees pending group invite; C sees 0
    const invitesB = await (await request.get('/api/conversations/group-invites', {
      headers: { Authorization: `Bearer ${tokenB}` },
    })).json();
    expect(invitesB.invites.length).toBe(1);
    const inviteBId = invitesB.invites[0]._id;

    // C cannot accept B's invite (403)
    const crossAccept = await request.post(`/api/conversations/group-invites/${inviteBId}/accept`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(crossAccept.status()).toBe(403);

    // B accepts group invite -> becomes participant
    const acceptInviteB = await request.post(`/api/conversations/group-invites/${inviteBId}/accept`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(acceptInviteB.status()).toBe(200);
    const acceptedBody = await acceptInviteB.json();
    expect(acceptedBody.conversation.participants.length).toBe(2);

    // Non-admin B cannot update group settings (403)
    const nonAdminSetting = await request.patch(`/api/conversations/${group._id}/group`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { onlyAdminsCanMessage: true },
    });
    expect(nonAdminSetting.status()).toBe(403);

    // Admin A locks messaging to admins only
    const lockRes = await request.patch(`/api/conversations/${group._id}/group`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { onlyAdminsCanMessage: true },
    });
    expect(lockRes.status()).toBe(200);

    // Non-admin B gets 403 trying to send message when locked
    const blockedMsg = await request.post(`/api/conversations/${group._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Can I speak here?' },
    });
    expect(blockedMsg.status()).toBe(403);

    // Admin A CAN send message when locked
    const adminMsg = await request.post(`/api/conversations/${group._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Admins announcement' },
    });
    expect(adminMsg.status()).toBe(201);

    // Admin A invites friend C -> pending invite created (C not yet participant)
    const addRes = await request.post(`/api/conversations/${group._id}/members`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { memberIds: [userC._id] },
    });
    expect(addRes.status()).toBe(200);
    const addBody = await addRes.json();
    expect(addBody.conversation.participants.length).toBe(2);
    expect(addBody.conversation.pendingInvites.length).toBe(1);
    const inviteCId = addBody.conversation.pendingInvites[0]._id;

    // C rejects invite -> stays outside group
    const rejectC = await request.post(`/api/conversations/group-invites/${inviteCId}/reject`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(rejectC.status()).toBe(200);

    // A re-invites C, then C accepts -> participants becomes 3
    const reinviteC = await request.post(`/api/conversations/${group._id}/members`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { memberIds: [userC._id] },
    });
    expect(reinviteC.status()).toBe(200);
    const reinviteId = (await reinviteC.json()).conversation.pendingInvites[0]._id;
    const acceptC = await request.post(`/api/conversations/group-invites/${reinviteId}/accept`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(acceptC.status()).toBe(200);
    expect((await acceptC.json()).conversation.participants.length).toBe(3);

    // Admin A promotes B to Admin
    const promoteRes = await request.post(`/api/conversations/${group._id}/admins/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(promoteRes.status()).toBe(200);

    // Now B CAN send message while locked
    const promotedMsg = await request.post(`/api/conversations/${group._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenB}` },
      data: { text: 'Now I am admin too!' },
    });
    expect(promotedMsg.status()).toBe(201);

    // B cannot dismiss creator A or delete group
    const dismissCreator = await request.delete(`/api/conversations/${group._id}/admins/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(dismissCreator.status()).toBe(403);

    const nonCreatorDelete = await request.delete(`/api/conversations/${group._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(nonCreatorDelete.status()).toBe(403);

    // C leaves group cleanly
    const leaveRes = await request.delete(`/api/conversations/${group._id}/members/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(leaveRes.status()).toBe(200);

    // Creator A deletes group cleanly
    const delRes = await request.delete(`/api/conversations/${group._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(delRes.status()).toBe(200);
  });

  test('5. Non-friend general DM creates Message Request (pending), sender cannot self-accept (403), recipient can accept or decline', async ({ request }) => {
    // Non-friend User A initiates general DM to User B -> pending request
    const createRes = await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userB._id, contextType: 'general' },
    });
    expect(createRes.status()).toBe(201);
    const { conversation } = await createRes.json();
    expect(conversation.requestStatus).toBe('pending');
    expect(conversation.requestedBy.toString()).toBe(userA._id.toString());

    // Sender A cannot self-accept (403)
    const selfAccept = await request.post(`/api/conversations/${conversation._id}/accept-request`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(selfAccept.status()).toBe(403);

    // Non-participant User C cannot accept (403)
    const outsiderAccept = await request.post(`/api/conversations/${conversation._id}/accept-request`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(outsiderAccept.status()).toBe(403);

    // Recipient B accepts -> becomes active
    const acceptRes = await request.post(`/api/conversations/${conversation._id}/accept-request`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(acceptRes.status()).toBe(200);
    const acceptBody = await acceptRes.json();
    expect(acceptBody.conversation.requestStatus).toBe('active');
    expect(acceptBody.conversation.requestedBy).toBeNull();

    // Non-friend User A initiates general DM to User C -> C declines -> messaging blocked (403)
    const reqC = await (await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userC._id, contextType: 'general' },
    })).json();
    expect(reqC.conversation.requestStatus).toBe('pending');

    const declineRes = await request.post(`/api/conversations/${reqC.conversation._id}/decline-request`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(declineRes.status()).toBe(200);

    const blockedMsg = await request.post(`/api/conversations/${reqC.conversation._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Message after decline' },
    });
    expect(blockedMsg.status()).toBe(403);
  });

  test('6. Listing/Work inquiries skip Message Requests (active immediately), and accepting a Friend Request auto-promotes pending DM to active', async ({ request }) => {
    const mongoose = require('mongoose');
    const techRefId = new mongoose.Types.ObjectId();

    // Non-friend listing inquiry (contextType: 'tech') -> immediately active
    const workRes = await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        recipientId: userB._id,
        contextType: 'tech',
        contextTitle: 'MacBook Pro M2',
        context: { module: 'tech', refId: techRefId, subject: 'MacBook Pro M2' },
      },
    });
    expect(workRes.status()).toBe(201);
    const workBody = await workRes.json();
    expect(workBody.conversation.requestStatus).toBe('active');
    expect(workBody.conversation.contextType).toBe('tech');
    expect(workBody.conversation.contextTitle).toBe('MacBook Pro M2');

    // Non-friend general DM from A -> C starts pending
    const dmRes = await (await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userC._id, contextType: 'general' },
    })).json();
    expect(dmRes.conversation.requestStatus).toBe('pending');

    // A sends friend request to C and C accepts -> pending DM auto-promotes to active
    const fr = await (await request.post(`/api/friends/request/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    const acceptFr = await request.post(`/api/friends/accept/${fr.requestId}`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    expect(acceptFr.status()).toBe(200);

    const updatedConv = await (await request.get(`/api/conversations/${dmRes.conversation._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(updatedConv.conversation.requestStatus).toBe('active');
  });

  test('7. Deduplicates 1-on-1 conversations across contexts & hides internal automated test accounts from directory', async ({ request }) => {
    const mongoose = require('mongoose');
    const Conversation = require('../src/models/Conversation');

    // Create internal automated test user
    const botUser = new User({
      name: 'KeepAlive Verification User',
      email: 'verifyuser_keepalive@cuiatk.edu.pk',
      passwordHash: 'Password123!',
      department: 'BCS',
      role: 'student',
      verified: true,
    });
    await botUser.save();

    // Public directory search hides test/keepalive accounts
    const dirRes = await (await request.get('/api/friends/search', {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(dirRes.users.map((u) => u.name)).toEqual(['Muhammad Shahryr', 'Sara Khan']);

    // Starting chat twice (general then tech context) reuses the exact same 1-on-1 conversation
    const first = await (await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userB._id, contextType: 'general' },
    })).json();

    const second = await (await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: {
        recipientId: userB._id,
        contextType: 'tech',
        contextTitle: 'Calculator',
        context: { module: 'tech', refId: new mongoose.Types.ObjectId(), subject: 'Calculator' },
      },
    })).json();

    expect(second.conversation._id).toBe(first.conversation._id);

    // Even if duplicate direct threads exist in DB, GET /api/conversations returns deduplicated rows
    await Conversation.create({
      isGroup: false,
      participants: [userA._id, userB._id],
      requestStatus: 'pending',
      requestedBy: userA._id,
    });
    const listRes = await (await request.get('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    const directWithB = listRes.conversations.filter(
      (c) => !c.isGroup && c.participants.some((p) => p._id.toString() === userB._id.toString())
    );
    expect(directWithB.length).toBe(1);
  });

  test('8. Public profile exposes exact friendshipStatus, friendRequestId, rollNumber, mutualFriendsCount & enforces block privacy', async ({ request }) => {
    // Self profile -> friendshipStatus: 'self'
    const selfRes = await (await request.get(`/api/profile/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(selfRes.friendshipStatus).toBe('self');
    expect(selfRes.user.rollNumber).toBe('FA23-BCS-029');
    expect(selfRes.user.isVerifiedStudent).toBe(true);
    expect(selfRes.user.email).toBeUndefined();

    // Non-friend -> 'none'
    const beforeReq = await (await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(beforeReq.friendshipStatus).toBe('none');
    expect(beforeReq.mutualFriendsCount).toBe(0);

    // Make A & C friends, and B & C friends so A and B have 1 mutual friend (C)
    const frAC = await (await request.post(`/api/friends/request/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    await request.post(`/api/friends/accept/${frAC.requestId}`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });
    const frBC = await (await request.post(`/api/friends/request/${userC._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    })).json();
    await request.post(`/api/friends/accept/${frBC.requestId}`, {
      headers: { Authorization: `Bearer ${tokenC}` },
    });

    // A sends friend request to B -> A sees outgoing_pending, B sees incoming_pending + 1 mutual friend
    const frAB = await (await request.post(`/api/friends/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    const profAtoB = await (await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(profAtoB.friendshipStatus).toBe('outgoing_pending');
    expect(profAtoB.friendRequestId).toBe(frAB.requestId);
    expect(profAtoB.mutualFriendsCount).toBe(1);
    expect(profAtoB.friendsCount).toBe(1);

    const profBtoA = await (await request.get(`/api/profile/${userA._id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    })).json();
    expect(profBtoA.friendshipStatus).toBe('incoming_pending');
    expect(profBtoA.friendRequestId).toBe(frAB.requestId);

    // B accepts -> both see 'friends'
    await request.post(`/api/friends/accept/${frAB.requestId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const profAfter = await (await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(profAfter.friendshipStatus).toBe('friends');

    // Start conversation A <-> B while unblocked, then B blocks A
    const convRes = await (await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userB._id, contextType: 'general' },
    })).json();
    await request.post(`/api/profile/${userA._id}/block`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });

    // Directory excludes blocked user, profile returns 404, new chat & sending DM & friend request return 403
    const searchAfterBlock = await (await request.get('/api/friends/search', {
      headers: { Authorization: `Bearer ${tokenA}` },
    })).json();
    expect(searchAfterBlock.users.map((u) => u._id)).not.toContain(userB._id.toString());

    const profBlocked = await request.get(`/api/profile/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(profBlocked.status()).toBe(404);

    const newConvBlocked = await request.post('/api/conversations', {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { recipientId: userB._id, contextType: 'general' },
    });
    expect(newConvBlocked.status()).toBe(403);

    const msgBlocked = await request.post(`/api/conversations/${convRes.conversation._id}/messages`, {
      headers: { Authorization: `Bearer ${tokenA}` },
      data: { text: 'Blocked message test' },
    });
    expect(msgBlocked.status()).toBe(403);

    // Unfriend check after block -> sending friend request is blocked (403)
    await request.delete(`/api/friends/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const frBlocked = await request.post(`/api/friends/request/${userB._id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(frBlocked.status()).toBe(403);
  });
});
