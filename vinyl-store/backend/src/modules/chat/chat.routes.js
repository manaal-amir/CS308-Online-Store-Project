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
router.patch('/:id/claim', authenticate, authorize('SUPPORT_AGENT'), chatController.claim);
router.patch('/:id/close', authenticate, chatController.close);
router.post(
  '/:conversationId/attachments',
  authenticate,
  upload.single('file'),
  validateChatAttachment,
  chatController.uploadAttachment
);

module.exports = router;