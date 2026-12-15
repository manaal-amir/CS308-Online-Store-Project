const express = require('express');
const router = express.Router();
const multer = require('multer');
const { authenticate, authorize } = require('../../middlewares/auth');
const { validateChatAttachment, CHAT_UPLOAD_LIMITS } = require('../../middlewares/chatAttachment');
const chatController = require('./chat.controller');

const upload = multer({ storage: multer.memoryStorage(), limits: CHAT_UPLOAD_LIMITS });

const optionalAuth = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header) return next();
  return authenticate(req, res, next);
};

router.post('/', optionalAuth, chatController.start);
router.get('/queue', authenticate, authorize('SUPPORT_AGENT'), chatController.queue);
router.get('/active', authenticate, authorize('SUPPORT_AGENT'), chatController.active);
router.patch('/:id/claim', authenticate, authorize('SUPPORT_AGENT'), chatController.claim);
router.patch('/:id/close', authenticate, chatController.close);

// Upload: optionalAuth so guests can upload too (with guestToken in body or x-guest-token header)
router.post(
  '/:conversationId/attachments',
  optionalAuth,
  upload.single('file'),
  validateChatAttachment,
  chatController.uploadAttachment
);

module.exports = router;