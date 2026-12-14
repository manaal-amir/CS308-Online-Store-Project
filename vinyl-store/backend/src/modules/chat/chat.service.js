const prisma = require('../../config/prisma');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function startConversation(user, guestToken) {
  if (user && user.role !== 'CUSTOMER') {
    throw httpError(403, 'Only customers can start a support chat');
  }

  // Only search when there is a real identity (user or guestToken).
  // Never search with guestToken: null, because logged-in customers also have null guestToken.
  const identityFilter = user ? { customerId: user.id } : { guestToken: guestToken };
  if (identityFilter.guestToken === null || identityFilter.guestToken === undefined) {
    // Guest with no token: no existing chat can belong to them, so create a fresh one.
    return prisma.chatConversation.create({
      data: {
        customerId: null,
        guestToken: crypto.randomUUID(),
        status: 'WAITING',
      },
      include: { messages: true },
    });
  }

  const existing = await prisma.chatConversation.findFirst({
    where: {
      ...identityFilter,
      status: { in: ['WAITING', 'ACTIVE'] },
    },
    include: { messages: true },
  });

  if (existing) return existing;

  const newGuestToken = user ? null : (guestToken || crypto.randomUUID());
  return prisma.chatConversation.create({
    data: {
      customerId: user ? user.id : null,
      guestToken: newGuestToken,
      status: 'WAITING',
    },
    include: { messages: true },
  });
}

async function getQueue() {
  return prisma.chatConversation.findMany({
    where: { status: 'WAITING' },
    orderBy: { createdAt: 'asc' },
    include: {
      customer: { select: { id: true, name: true, lastname: true } },
      messages: { take: 1, orderBy: { createdAt: 'desc' } },
    },
  });
}

async function claimConversation(conversationId, agentId) {
  const result = await prisma.chatConversation.updateMany({
    where: { id: conversationId, status: 'WAITING' },
    data: { status: 'ACTIVE', agentId },
  });
  if (result.count === 0) throw httpError(409, 'Chat is already claimed or closed');
  return prisma.chatConversation.findUnique({
    where: { id: conversationId },
    include: { customer: true, agent: true, messages: true },
  });
}

async function closeConversation(conversationId, userId, role) {
  const conversation = await prisma.chatConversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw httpError(404, 'Conversation not found');
  if (role !== 'SUPPORT_AGENT' && conversation.customerId !== userId) {
    throw httpError(403, 'Forbidden');
  }
  return prisma.chatConversation.update({
    where: { id: conversationId },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
}

async function saveAttachment(conversationId, userId, role, attachment) {
  const conversation = await prisma.chatConversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw httpError(404, 'Conversation not found');
  if (conversation.status === 'CLOSED') throw httpError(409, 'This chat is closed');
  if (role !== 'SUPPORT_AGENT' && conversation.customerId !== userId) {
    throw httpError(403, 'Forbidden');
  }
  if (!attachment?.buffer) throw httpError(400, 'No file content');

  const uploadDir = path.join(__dirname, '../../../uploads', String(conversationId));
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

  const fileName = `${crypto.randomUUID()}.${attachment.extension}`;
  const filePath = path.join(uploadDir, fileName);
  const url = `/uploads/${conversationId}/${fileName}`;

  fs.writeFileSync(filePath, attachment.buffer);
  return url;
}

module.exports = {
  startConversation,
  getQueue,
  claimConversation,
  closeConversation,
  saveAttachment,
};