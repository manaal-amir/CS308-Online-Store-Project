//Serves chat attachments to the people who are allowed to see the conversation
//(SCRUM-280). Replaces the unauthenticated express.static('/uploads') route.
//A customer sees their own conversation's files, an agent only sees files of the
//conversation they have claimed (agentId set), and a guest sees files of their own
//chat when they send the matching x-guest-token header.
const express = require('express');
const fs = require('fs');
const path = require('path');
const prisma = require('../../config/prisma');
const { authenticate } = require('../../middlewares/auth');
const { uploadHeaders } = require('../../middlewares/securityHeaders');

const router = express.Router();

//a UUID file name with one of the allowed extensions — no slashes or dots that could
//leave the uploads folder
const FILE_NAME = /^[0-9a-f-]+\.(jpg|png|gif|webp|pdf|mp4|webm)$/i;

//runs on every GET /uploads/:conversationId/:fileName
//guests have no Authorization header, so optionalAuth lets them through to the
//guest-token check below, while logged-in users are verified as usual
function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
}

async function loadConversation(conversationId) {
  if (!Number.isInteger(conversationId) || conversationId < 1) return null;
  return prisma.chatConversation.findUnique({
    where: { id: conversationId },
    select: { customerId: true, agentId: true, guestToken: true },
  });
}

//true when this requester is allowed to read files of this conversation
//the agent rule is stricter than the socket's canAccessConversation: only the agent
//who has claimed the chat (agentId) may read its attachments, not every support agent
function canReadAttachments(conversation, user, guestToken) {
  if (!conversation) return false;
  if (user) {
    if (user.role === 'CUSTOMER' && conversation.customerId === user.id) return true;
    if (user.role === 'SUPPORT_AGENT' && conversation.agentId === user.id) return true;
    return false;
  }
  return Boolean(guestToken) && conversation.guestToken === guestToken;
}

async function authorizeAttachment(req, res, next) {
  try {
    const conversationId = Number(req.params.conversationId);
    const fileName = req.params.fileName;

    if (!Number.isInteger(conversationId) || conversationId < 1) {
      return res.status(400).json({ error: 'Invalid conversation id' });
    }
    if (!FILE_NAME.test(fileName)) {
      return res.status(400).json({ error: 'Invalid file name' });
    }

    const conversation = await loadConversation(conversationId);
    if (!conversation) return res.status(404).json({ error: 'Not found' });

    const guestToken = req.headers['x-guest-token'];
    if (!canReadAttachments(conversation, req.user, guestToken)) {
      //404, not 403 — don't reveal that the conversation exists
      return res.status(404).json({ error: 'Not found' });
    }

    req.attachmentPath = path.join(
      __dirname,
      '../../../uploads',
      String(conversationId),
      fileName
    );
    next();
  } catch (err) {
    next(err);
  }
}

router.get('/:conversationId/:fileName', optionalAuth, authorizeAttachment, (req, res, next) => {
  if (!fs.existsSync(req.attachmentPath)) {
    return res.status(404).json({ error: 'Not found' });
  }
  //same security headers as before: CSP sandbox for non-pdf, pdf as download
  uploadHeaders(res, req.attachmentPath);
  res.sendFile(req.attachmentPath, (err) => {
    if (err) next(err);
  });
});

module.exports = router;