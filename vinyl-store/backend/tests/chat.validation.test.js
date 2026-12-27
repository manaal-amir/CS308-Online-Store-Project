//checks the data that arrives through the chat socket, which never goes through the express routes
const { checkJoin, checkMessage } = require('../src/modules/chat/chat.validation');

describe('chat socket data', () => {
  //test 1: a normal message is accepted, the id becomes a number and spaces are trimmed
  it('accepts a normal message', () => {
    expect(
      checkMessage({ conversationId: '12', content: '  Hello, where is my order?  ' })
    ).toEqual({
      conversationId: 12,
      content: 'Hello, where is my order?',
    });
  });

  //test 2: messages can have more than one line
  it('keeps line breaks in a message', () => {
    expect(checkMessage({ conversationId: 3, content: 'Hi\nOrder #4' }).content).toBe(
      'Hi\nOrder #4'
    );
  });

  //test 3: anything that is not text is refused instead of crashing the handler
  it('refuses content that is not text', () => {
    expect(checkMessage({ conversationId: 3, content: { $ne: 1 } }).error).toBe(
      'content must be a string'
    );
    expect(checkMessage({ conversationId: 3, content: ['hi'] }).error).toBe(
      'content must be a string'
    );
  });

  //test 4: a very long message is refused, 2000 characters is enough for a support chat
  it('limits the message length', () => {
    expect(checkMessage({ conversationId: 3, content: 'a'.repeat(2000) }).error).toBeUndefined();
    expect(checkMessage({ conversationId: 3, content: 'a'.repeat(2001) }).error).toBe(
      'content must be at most 2000 characters'
    );
  });

  //test 5: hidden control characters are refused like in the rest of the api
  it('refuses control characters', () => {
    expect(checkMessage({ conversationId: 3, content: 'hi\u0000' }).error).toBe(
      'content contains characters that are not allowed'
    );
  });

  //test 6: the conversation id must be a real id
  it('refuses a bad conversation id', () => {
    for (const conversationId of [undefined, 'abc', 0, -1, 1.5, '1e3', 2147483648, { id: 1 }]) {
      expect(checkJoin({ conversationId }).error).toBeDefined();
      expect(checkMessage({ conversationId, content: 'hi' }).error).toBeDefined();
    }
    expect(checkJoin({ conversationId: '7' })).toEqual({ conversationId: 7 });
  });

  //test 7: a missing payload is an error, not a crash
  it('handles a missing payload', () => {
    expect(checkJoin(undefined).error).toBe('conversationId is required');
    expect(checkMessage(null).error).toBe('conversationId is required');
  });
});
