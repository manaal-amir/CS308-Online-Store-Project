const jwt = require('jsonwebtoken');
const prisma = require('../../config/prisma');
const { isTokenRevoked } = require('../auth/tokenRevocation');
const { checkJoin, checkMessage } = require('./chat.validation');

module.exports = function initChatSocket(io) {
  // 1. Authentication handshake — same revocation check as the HTTP authenticate middleware
  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      socket.user = { id: null, role: 'GUEST' };
      return next();
    }

    try {
      if (await isTokenRevoked(token)) {
        socket.user = { id: null, role: 'GUEST' };
        return next();
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.user = { id: decoded.id, role: decoded.role };
      next();
    } catch {
      //an invalid or expired token connects as a guest instead of failing
      socket.user = { id: null, role: 'GUEST' };
      next();
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.id} (User: ${socket.user.id || 'Guest'})`);

    if (socket.user.role === 'SUPPORT_AGENT') {
      socket.join('agents');
    }

    // Ownership rule shared by join_chat and send_message
    function canAccessConversation(conversation) {
      if (!conversation) return false;
      if (socket.user.role === 'SUPPORT_AGENT') return true;
      if (socket.user.id && conversation.customerId === socket.user.id) return true;
      const guestToken = socket.handshake.auth.guestToken;
      if (
        socket.user.role === 'GUEST' &&
        typeof guestToken === 'string' &&
        guestToken !== '' &&
        conversation.guestToken === guestToken
      ) {
        return true;
      }
      return false;
    }

    socket.on('join_chat', async (payload) => {
      try {
        //socket data skips the express routes, so it is checked here like a request body
        const { conversationId, error } = checkJoin(payload);
        if (error) return socket.emit('error', { message: error });

        const conversation = await prisma.chatConversation.findUnique({
          where: { id: conversationId },
          include: {
            customer: {
              select: { id: true, name: true, lastname: true, email: true, homeAddress: true },
            },
          },
        });

        if (!conversation) return socket.emit('error', { message: 'Conversation not found' });
        if (!canAccessConversation(conversation)) {
          return socket.emit('error', { message: 'Unauthorized for this chat' });
        }

        socket.join(`chat_${conversationId}`);

        if (socket.user.role === 'SUPPORT_AGENT' && conversation.customerId) {
          const [cart, orders, wishlist] = await Promise.all([
            prisma.cart.findUnique({
              where: { userId: conversation.customerId },
              include: { items: { include: { product: { select: { name: true } } } } },
            }),
            prisma.order.findMany({
              where: { userId: conversation.customerId },
              orderBy: { createdAt: 'desc' },
              take: 5,
              select: { id: true, status: true, totalPrice: true, createdAt: true },
            }),
            prisma.wishList.findUnique({
              where: { userId: conversation.customerId },
              include: { items: { include: { product: { select: { name: true } } } } },
            }),
          ]);

          socket.emit('customer_context', {
            customer: conversation.customer,
            cart: cart
              ? cart.items.map((i) => ({ name: i.product.name, quantity: i.quantity }))
              : [],
            orders,
            wishlist: wishlist ? wishlist.items.map((i) => ({ name: i.product.name })) : [],
          });
        }
      } catch (error) {
        console.error(error);
      }
    });

    socket.on('send_message', async (payload) => {
      try {
        //an empty message is ignored like before, any other bad data gets an error back
        if (typeof payload?.content === 'string' && payload.content.trim() === '') return;
        const { conversationId, content, error } = checkMessage(payload);
        if (error) return socket.emit('error', { message: error });

        const conversation = await prisma.chatConversation.findUnique({
          where: { id: conversationId },
          select: { customerId: true, guestToken: true, status: true },
        });
        if (!conversation) return socket.emit('error', { message: 'Conversation not found' });
        if (conversation.status === 'CLOSED') {
          return socket.emit('error', { message: 'This chat is closed' });
        }
        if (!canAccessConversation(conversation)) {
          return socket.emit('error', { message: 'Unauthorized for this chat' });
        }

        const message = await prisma.chatMessage.create({
          data: {
            conversationId,
            senderType:
              socket.user.role === 'GUEST'
                ? 'GUEST'
                : socket.user.role === 'CUSTOMER'
                  ? 'CUSTOMER'
                  : 'AGENT',
            senderId: socket.user.id,
            content,
          },
        });

        io.to(`chat_${conversationId}`).emit('new_message', message);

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
