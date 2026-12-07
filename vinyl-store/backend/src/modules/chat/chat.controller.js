const chatService = require('./chat.service');

async function start(req, res, next) {
  try {
    const { guestToken } = req.body;
    // req.user is set by authenticate middleware, or null if guest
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
    res.status(200).json(conversation);
  } catch (err) {
    next(err);
  }
}

async function uploadAttachment(req, res, next) {
  try {
    if (!req.attachment) return res.status(400).json({ error: 'No valid file uploaded' });
    const url = await chatService.saveAttachment(
      Number(req.params.conversationId),
      req.user.id,
      req.user.role,
      req.attachment
    );
    res.status(201).json({ url, type: req.attachment.mimeType });
  } catch (err) {
    next(err);
  }
}
module.exports = { start, queue, claim, close, uploadAttachment };