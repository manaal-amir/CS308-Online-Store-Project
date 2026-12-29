const express = require('express');
const router = express.Router();
const multer = require('multer');
const { authenticate, authorize } = require('../../middlewares/auth');
const { validateChatAttachment, CHAT_UPLOAD_LIMITS } = require('../../middlewares/chatAttachment');
const chatController = require('./chat.controller');
const validate = require('../../middlewares/validate');
const { GUEST_TOKEN_RULE } = require('./chat.validation');

const upload = multer({ storage: multer.memoryStorage(), limits: CHAT_UPLOAD_LIMITS });

const optionalAuth = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header) return next();
  return authenticate(req, res, next);
};

//biggest number an Int column in the database can store
const MAX_INT = 2147483647;
const idRule = { params: { id: { required: true, type: 'integer', min: 1, max: MAX_INT } } };
const conversationIdRule = {
  params: { conversationId: { required: true, type: 'integer', min: 1, max: MAX_INT } },
};

//guestToken must be plain text, an object like { "not": "x" } would be read by prisma as a
//search filter and could return another guest's chat
const startRules = { body: { guestToken: GUEST_TOKEN_RULE } };

router.post('/', optionalAuth, validate(startRules), chatController.start);
router.get('/queue', authenticate, authorize('SUPPORT_AGENT'), chatController.queue);
router.get('/active', authenticate, authorize('SUPPORT_AGENT'), chatController.active);
router.patch(
  '/:id/claim',
  authenticate,
  authorize('SUPPORT_AGENT'),
  validate(idRule),
  chatController.claim
);
router.patch('/:id/close', authenticate, validate(idRule), chatController.close);

// Upload: optionalAuth so guests can upload too (with guestToken in body or x-guest-token header)
//the form fields only exist after multer has read the upload, so guestToken is checked after it
router.post(
  '/:conversationId/attachments',
  optionalAuth,
  validate(conversationIdRule),
  upload.single('file'),
  validate({ body: { guestToken: GUEST_TOKEN_RULE } }),
  validateChatAttachment,
  chatController.uploadAttachment
);

module.exports = router;
