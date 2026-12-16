const chatService = require('./chat.service');
const prisma = require('../../config/prisma');

async function start(req, res, next) {
  try {
    const { guestToken } = req.body;
    const conversation = await chatService.startConversation(req.user, guestToken);
    res.status(201).json(conversation);
  } catch (err) {
    next(err);
  }
}

async function queue(req, res, next) {
  try {
    const conversations = await chatService.getQueue();
    res.status(200).json(conversations);
  } catch (err) {
    next(err);
  }
}

async function active(req, res, next) {
  try {
    const conversations = await chatService.getActiveByAgent(req.user.id);
    res.status(200).json(conversations);
  } catch (err) {
    next(err);
  }
}

async function claim(req, res, next) {
  try {
    const conversation = await chatService.claimConversation(
      Number(req.params.id),
      req.user.id
    );
    res.status(200).json(conversation);
  } catch (err) {
    next(err);
  }
}

async function close(req, res, next) {
  try {
    const conversation = await chatService.closeConversation(
      Number(req.params.id),
      req.user.id,
      req.user.role
    );

    // Notify everyone in the chat room that it has ended
    const io = req.app.get('io');
    if (io) {
      io.to(`chat_${conversation.id}`).emit('chat_closed', {
        conversationId: conversation.id,
        closedAt: conversation.closedAt,
        closedBy: req.user.role === 'SUPPORT_AGENT' ? 'AGENT' : 'CUSTOMER',
      });
    }

    res.status(200).json(conversation);
  } catch (err) {
    next(err);
  }
}

async function uploadAttachment(req, res, next) {
  try {
    if (!req.attachment || !req.file?.buffer) {
      return res.status(400).json({ error: 'No valid file uploaded' });
    }

    const conversationId = Number(req.params.conversationId);
    const guestToken = req.body.guestToken || req.headers['x-guest-token'];

    // For guests, verify the guestToken matches the conversation
    if (!req.user) {
      const conversation = await prisma.chatConversation.findUnique({
        where: { id: conversationId },
        select: { guestToken: true },
      });
      if (!conversation || conversation.guestToken !== guestToken) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }

    const url = await chatService.saveAttachment(
      conversationId,
      req.user?.id ?? null,
      req.user?.role || 'GUEST',
      { ...req.attachment, buffer: req.file.buffer }
    );

    const message = await prisma.chatMessage.create({
      data: {
        conversationId,
        senderType: req.user
          ? req.user.role === 'CUSTOMER'
            ? 'CUSTOMER'
            : 'AGENT'
          : 'GUEST',
        senderId: req.user?.id ?? null,
        attachmentUrl: url,
        attachmentType: req.attachment.mimeType,
      },
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`chat_${conversationId}`).emit('new_message', message);
      if (req.user?.role !== 'SUPPORT_AGENT') {
        io.to('agents').emit('chat_activity', { conversationId, message });
      }
    }

    res.status(201).json({ url, type: req.attachment.mimeType, message });
  } catch (err) {
    next(err);
  }
}

module.exports = { start, queue, active, claim, close, uploadAttachment };