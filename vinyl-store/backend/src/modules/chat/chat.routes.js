const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../../middlewares/auth');
const chatController = require('./chat.controller');

// Start a conversation (guests and customers)
// We use a custom auth middleware here to allow guests
const optionalAuth = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header) return next(); // Guest
  return authenticate(req, res, next);
};

router.post('/', optionalAuth, chatController.start);

// Agent-only routes
router.get('/queue', authenticate, authorize('SUPPORT_AGENT'), chatController.queue);
router.patch('/:id/claim', authenticate, authorize('SUPPORT_AGENT'), chatController.claim);
router.patch('/:id/close', authenticate, chatController.close);

module.exports = router;