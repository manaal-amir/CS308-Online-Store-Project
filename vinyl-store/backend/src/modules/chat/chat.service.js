const prisma = require('../../config/prisma');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Start a conversation for a guest or logged-in customer
async function startConversation(user, guestToken) {
  if (user && user.role !== 'CUSTOMER') {
    throw httpError(403, 'Only customers can start a support chat');
  }

  // Check if the user/guest already has an open conversation
  const existing = await prisma.chatConversation.findFirst({
    where: {
      OR: [
        user ? { customerId: user.id } : { guestToken: guestToken || null },
      ],
      status: { in: ['WAITING', 'ACTIVE'] },
    },
    include: { messages: true },
  });

  if (existing) {
    return existing;
  }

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

// Get the queue of waiting conversations (for agents)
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

// Claim a waiting conversation
async function claimConversation(conversationId, agentId) {
  // Atomic update to prevent two agents claiming at the same time
  const result = await prisma.chatConversation.updateMany({
    where: { id: conversationId, status: 'WAITING' },
    data: { status: 'ACTIVE', agentId },
  });

  if (result.count === 0) {
    throw httpError(409, 'Chat is already claimed or closed');
  }

  return prisma.chatConversation.findUnique({
    where: { id: conversationId },
    include: { customer: true, agent: true, messages: true },
  });
}

// Close a conversation
async function closeConversation(conversationId, userId, role) {
  const conversation = await prisma.chatConversation.findUnique({
    where: { id: conversationId },
  });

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
  if (role !== 'SUPPORT_AGENT' && conversation.customerId !== userId) throw httpError(403, 'Forbidden');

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