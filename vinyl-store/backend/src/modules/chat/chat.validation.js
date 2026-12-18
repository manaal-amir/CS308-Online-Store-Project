const { checkValue } = require('../../middlewares/validate');

//biggest number an Int column in the database can store
const MAX_INT = 2147483647;

//the frontend makes guest tokens with crypto.randomUUID(), e.g. 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
const GUEST_TOKEN_RULE = {
  type: 'string',
  pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  patternMessage: 'guestToken must be a valid guest token',
};

const CONVERSATION_ID_RULE = { required: true, type: 'integer', min: 1, max: MAX_INT };

//a chat message can have line breaks, but not more than this many characters
const MESSAGE_RULE = { required: true, type: 'string', maxLength: 2000, multiline: true };

//socket events don't go through the express routes, so their data is checked here
//returns { conversationId } or { conversationId, content } when valid, or { error } when not
function checkJoin(payload) {
  const { value, error } = checkValue(
    'conversationId',
    payload?.conversationId,
    CONVERSATION_ID_RULE
  );
  return error ? { error } : { conversationId: value };
}

function checkMessage(payload) {
  const id = checkValue('conversationId', payload?.conversationId, CONVERSATION_ID_RULE);
  if (id.error) return { error: id.error };
  const content = checkValue('content', payload?.content, MESSAGE_RULE);
  if (content.error) return { error: content.error };
  return { conversationId: id.value, content: content.value };
}

module.exports = { GUEST_TOKEN_RULE, MESSAGE_RULE, checkJoin, checkMessage };
