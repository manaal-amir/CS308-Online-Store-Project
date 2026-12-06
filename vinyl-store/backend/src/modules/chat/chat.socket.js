const jwt = require('jsonwebtoken');
const prisma = require('../../config/prisma');

module.exports = function initChatSocket(io) {
  // 1. Authentication Handshake
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      socket.user = { id: null, role: 'GUEST' };
      return next();
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = { id: decoded.id, role: decoded.role };
      next();
    } catch (err) {
      socket.user = { id: null, role: 'GUEST' };
      next();
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.id} (User: ${socket.user.id || 'Guest'})`);

    if (socket.user.role === 'SUPPORT_AGENT') {
      socket.join('agents');
    }

    // 2. Join a specific conversation room
    socket.on('join_chat', async ({ conversationId }) => {
      try {
        const conversation = await prisma.chatConversation.findUnique({
          where: { id: Number(conversationId) },
        });

        if (!conversation) {
          return socket.emit('error', { message: 'Conversation not found' });
        }

        // If it's a guest, verify their guestToken matches
        if (socket.user.role === 'GUEST' && conversation.guestToken !== socket.handshake.auth.guestToken) {
          return socket.emit('error', { message: 'Unauthorized for this chat' });
        }

        socket.join(`chat_${conversationId}`);
        console.log(`[Socket] ${socket.id} joined room chat_${conversationId}`);
      } catch (error) {
        console.error(error);
      }
    });

    // 3. Send a message
    socket.on('send_message', async ({ conversationId, content }) => {
      try {
        if (!content || content.trim() === '') return;

        const message = await prisma.chatMessage.create({
          data: {
            conversationId: Number(conversationId),
            senderType: socket.user.role === 'GUEST' ? 'GUEST' : 
                        socket.user.role === 'CUSTOMER' ? 'CUSTOMER' : 'AGENT',
            senderId: socket.user.id,
            content: content.trim(),
          },
        });

        // Emit to everyone in the chat room (customer + agent)
        io.to(`chat_${conversationId}`).emit('new_message', message);

        // If the message is from a customer/guest, alert the agents' queue
        if (socket.user.role !== 'SUPPORT_AGENT') {
          io.to('agents').emit('chat_activity', { conversationId, message });
        }
      } catch (error) {
        console.error('[Socket Message Error]', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    socket.on('disconnect', () => {
      console.log(`[Socket] Disconnected: ${socket.id}`);
    });
  });
};