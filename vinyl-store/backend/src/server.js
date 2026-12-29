require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const prisma = require('./config/prisma');
const initChatSocket = require('./modules/chat/chat.socket');
const { getKey } = require('./config/encryption');

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  },
});

// Expose io so the upload controller can emit chat messages
app.set('io', io);

initChatSocket(io);

async function main() {
  //stop at startup, not at the first checkout, if the encryption key is missing
  getKey();
  await prisma.$connect();
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
