// Unit tests for the chat service (SCRUM-91). Prisma and fs are mocked, so
// no database or file system is touched. The socket ownership rule is tested separately
// in chat.socket.test.js.
jest.mock('../src/config/prisma', () => ({
  chatConversation: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  },
}));

jest.mock('fs', () => ({
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

const prisma = require('../src/config/prisma');
const fs = require('fs');
const chatService = require('../src/modules/chat/chat.service');

beforeEach(() => {
  jest.resetAllMocks();
  fs.existsSync.mockReturnValue(false);
});

const guestToken = 'guest-abc';

function conversation(overrides = {}) {
  return {
    id: 1,
    status: 'WAITING',
    guestToken: null,
    customerId: 7,
    agentId: null,
    createdAt: new Date(),
    messages: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// startConversation
// ---------------------------------------------------------------------------
describe('startConversation', () => {
  it('returns the customer existing open chat', async () => {
    const existing = conversation({ id: 5, customerId: 7 });
    prisma.chatConversation.findFirst.mockResolvedValue(existing);

    const result = await chatService.startConversation({ id: 7, role: 'CUSTOMER' });

    expect(result).toBe(existing);
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith({
      where: { customerId: 7, status: { in: ['WAITING', 'ACTIVE'] } },
      include: { messages: true },
    });
    expect(prisma.chatConversation.create).not.toHaveBeenCalled();
  });

  it('creates a new customer chat with customerId and no guestToken when none exists', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(null);
    prisma.chatConversation.create.mockResolvedValue(conversation({ id: 6, customerId: 7 }));

    const result = await chatService.startConversation({ id: 7, role: 'CUSTOMER' });

    expect(result.id).toBe(6);
    expect(prisma.chatConversation.create).toHaveBeenCalledWith({
      data: { customerId: 7, guestToken: null, status: 'WAITING' },
      include: { messages: true },
    });
  });

  it('returns the guest existing open chat by guestToken', async () => {
    const existing = conversation({ id: 8, customerId: null, guestToken });
    prisma.chatConversation.findFirst.mockResolvedValue(existing);

    const result = await chatService.startConversation(undefined, guestToken);

    expect(result).toBe(existing);
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith({
      where: { guestToken, status: { in: ['WAITING', 'ACTIVE'] } },
      include: { messages: true },
    });
  });

  it('creates a guest chat with the given guestToken when none exists', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(null);
    prisma.chatConversation.create.mockResolvedValue(
      conversation({ id: 9, customerId: null, guestToken })
    );

    const result = await chatService.startConversation(undefined, guestToken);

    expect(result.id).toBe(9);
    expect(prisma.chatConversation.create).toHaveBeenCalledWith({
      data: { customerId: null, guestToken, status: 'WAITING' },
      include: { messages: true },
    });
  });

  it('creates a fresh guest chat with a random token when no token is given', async () => {
    // guest-leak fix: a guest with no token must never search guestToken: null
    prisma.chatConversation.create.mockResolvedValue(
      conversation({ id: 10, customerId: null, guestToken: 'a-real-uuid-here' })
    );

    const result = await chatService.startConversation(undefined, undefined);

    expect(result.id).toBe(10);
    expect(prisma.chatConversation.findFirst).not.toHaveBeenCalled();
    const call = prisma.chatConversation.create.mock.calls[0][0];
    expect(call.data.customerId).toBeNull();
    expect(call.data.status).toBe('WAITING');
    expect(typeof call.data.guestToken).toBe('string');
    expect(call.data.guestToken.length).toBeGreaterThan(10);
  });

  it('rejects a non-customer role with 403', async () => {
    await expect(
      chatService.startConversation({ id: 3, role: 'PRODUCT_MANAGER' })
    ).rejects.toMatchObject({ status: 403 });
  });
});

// ---------------------------------------------------------------------------
// getQueue
// ---------------------------------------------------------------------------
describe('getQueue', () => {
  it('returns WAITING conversations oldest first with last message', async () => {
    prisma.chatConversation.findMany.mockResolvedValue([]);

    await chatService.getQueue();

    expect(prisma.chatConversation.findMany).toHaveBeenCalledWith({
      where: { status: 'WAITING' },
      orderBy: { createdAt: 'asc' },
      include: {
        customer: { select: { id: true, name: true, lastname: true } },
        messages: { take: 1, orderBy: { createdAt: 'desc' } },
      },
    });
  });
});

// ---------------------------------------------------------------------------
// claimConversation
// ---------------------------------------------------------------------------
describe('claimConversation', () => {
  it('claims a waiting chat and sets the agent', async () => {
    prisma.chatConversation.updateMany.mockResolvedValue({ count: 1 });
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 1, status: 'ACTIVE', agentId: 3 })
    );

    const result = await chatService.claimConversation(1, 3);

    expect(prisma.chatConversation.updateMany).toHaveBeenCalledWith({
      where: { id: 1, status: 'WAITING' },
      data: { status: 'ACTIVE', agentId: 3 },
    });
    expect(result.status).toBe('ACTIVE');
  });

  it('returns 409 when the chat was already claimed', async () => {
    prisma.chatConversation.updateMany.mockResolvedValue({ count: 0 });

    await expect(chatService.claimConversation(1, 3)).rejects.toMatchObject({
      status: 409,
      message: 'Chat is already claimed or closed',
    });
    expect(prisma.chatConversation.findUnique).not.toHaveBeenCalled();
  });

  it('returns 409 for a closed chat (no row updated)', async () => {
    prisma.chatConversation.updateMany.mockResolvedValue({ count: 0 });

    await expect(chatService.claimConversation(2, 3)).rejects.toMatchObject({ status: 409 });
  });
});

// ---------------------------------------------------------------------------
// getActiveByAgent
// ---------------------------------------------------------------------------
describe('getActiveByAgent', () => {
  it('returns only this agent ACTIVE conversations, with customer and messages', async () => {
    prisma.chatConversation.findMany.mockResolvedValue([]);

    await chatService.getActiveByAgent(3);

    expect(prisma.chatConversation.findMany).toHaveBeenCalledWith({
      where: { agentId: 3, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      include: {
        customer: { select: { id: true, name: true, lastname: true, email: true } },
        messages: { orderBy: { createdAt: 'asc' }, take: 50 },
      },
    });
  });
});

// ---------------------------------------------------------------------------
// closeConversation
// ---------------------------------------------------------------------------
describe('closeConversation', () => {
  it('an agent can close any conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 1, customerId: 7 })
    );
    prisma.chatConversation.update.mockResolvedValue(
      conversation({ id: 1, status: 'CLOSED' })
    );

    await chatService.closeConversation(1, 3, 'SUPPORT_AGENT');

    expect(prisma.chatConversation.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: 'CLOSED', closedAt: expect.any(Date) },
    });
  });

  it('a customer can close their own conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 1, customerId: 7 })
    );
    prisma.chatConversation.update.mockResolvedValue(
      conversation({ id: 1, status: 'CLOSED' })
    );

    await chatService.closeConversation(1, 7, 'CUSTOMER');

    expect(prisma.chatConversation.update).toHaveBeenCalled();
  });

  it('a customer cannot close another customer conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 1, customerId: 99 })
    );

    await expect(
      chatService.closeConversation(1, 7, 'CUSTOMER')
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.chatConversation.update).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(null);

    await expect(
      chatService.closeConversation(999, 7, 'CUSTOMER')
    ).rejects.toMatchObject({ status: 404 });
  });
});

// ---------------------------------------------------------------------------
// saveAttachment
// ---------------------------------------------------------------------------
describe('saveAttachment', () => {
  const attachment = { buffer: Buffer.from('abc'), extension: 'png', mimeType: 'image/png' };

  it('saves a file for the owning customer and returns the /uploads URL', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: 7, status: 'ACTIVE' })
    );

    const url = await chatService.saveAttachment(4, 7, 'CUSTOMER', attachment);

    expect(url).toMatch(/^\/uploads\/4\/[0-9a-f-]+\.png$/);
    expect(fs.mkdirSync).toHaveBeenCalled();
    expect(fs.writeFileSync).toHaveBeenCalledWith(
      expect.stringMatching(/uploads[\\/]4[\\/][0-9a-f-]+\.png$/),
      attachment.buffer
    );
  });

  it('an agent can save an attachment', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: 7, status: 'ACTIVE' })
    );

    await chatService.saveAttachment(4, 3, 'SUPPORT_AGENT', attachment);

    expect(fs.writeFileSync).toHaveBeenCalled();
  });

  it('a guest can save an attachment if the conversation has a guestToken', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: null, guestToken, status: 'ACTIVE' })
    );

    await chatService.saveAttachment(4, null, 'GUEST', attachment);

    expect(fs.writeFileSync).toHaveBeenCalled();
  });

  it('refuses an attachment on a CLOSED chat', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: 7, status: 'CLOSED' })
    );

    await expect(
      chatService.saveAttachment(4, 7, 'CUSTOMER', attachment)
    ).rejects.toMatchObject({ status: 409, message: 'This chat is closed' });
    expect(fs.writeFileSync).not.toHaveBeenCalled();
  });

  it('refuses a customer who does not own the conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: 99, status: 'ACTIVE' })
    );

    await expect(
      chatService.saveAttachment(4, 7, 'CUSTOMER', attachment)
    ).rejects.toMatchObject({ status: 403 });
  });

  it('refuses a GUEST when the conversation has no guestToken', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: null, guestToken: null, status: 'ACTIVE' })
    );

    await expect(
      chatService.saveAttachment(4, null, 'GUEST', attachment)
    ).rejects.toMatchObject({ status: 403 });
  });

  it('returns 404 for a missing conversation', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(null);

    await expect(
      chatService.saveAttachment(999, 7, 'CUSTOMER', attachment)
    ).rejects.toMatchObject({ status: 404 });
  });

  it('returns 400 when the file has no buffer', async () => {
    prisma.chatConversation.findUnique.mockResolvedValue(
      conversation({ id: 4, customerId: 7, status: 'ACTIVE' })
    );

    await expect(
      chatService.saveAttachment(4, 7, 'CUSTOMER', { extension: 'png' })
    ).rejects.toMatchObject({ status: 400, message: 'No file content' });
  });
});