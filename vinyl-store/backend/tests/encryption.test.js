//checks the encryption itself and which values the prisma extension changes
const { encrypt, decrypt, isEncrypted } = require('../src/config/encryption');
const { encryptArgs, decryptResult } = require('../src/config/fieldEncryption');

beforeAll(() => {
  process.env.DATA_ENCRYPTION_KEY = 'ab'.repeat(32);
});

describe('encrypt and decrypt', () => {
  //test 1: the text comes back and is not readable while stored
  it('gives back the original text', () => {
    const stored = encrypt('Bağdat Caddesi 1, İstanbul');
    expect(isEncrypted(stored)).toBe(true);
    expect(stored).not.toContain('Caddesi');
    expect(decrypt(stored)).toBe('Bağdat Caddesi 1, İstanbul');
  });

  //test 2: the iv is random, so equal values can not be spotted in the database
  it('gives a different result every time', () => {
    expect(encrypt('4242')).not.toBe(encrypt('4242'));
  });

  //test 3: changed data is detected
  it('rejects a value that was changed', () => {
    const parts = encrypt('4242').split(':');
    const data = Buffer.from(parts[4], 'base64');
    data[0] ^= 1;
    parts[4] = data.toString('base64');
    expect(() => decrypt(parts.join(':'))).toThrow();
  });

  //test 4: rows from before the change still load
  it('returns unencrypted values as they are', () => {
    expect(decrypt('4242')).toBe('4242');
  });

  //test 5: no key, no writing
  it('refuses to work without a proper key', () => {
    const key = process.env.DATA_ENCRYPTION_KEY;
    process.env.DATA_ENCRYPTION_KEY = 'short';
    expect(() => encrypt('4242')).toThrow('DATA_ENCRYPTION_KEY');
    process.env.DATA_ENCRYPTION_KEY = key;
  });
});

describe('prisma field encryption', () => {
  //test 6: nested writes are covered, filters and other fields are not touched
  it('encrypts the sensitive fields of the data only', () => {
    const createdAt = new Date();
    const args = {
      where: { id: 1 },
      data: {
        createdAt,
        cardLast4: '4242',
        homeAddress: { set: 'Test St 1' },
        name: 'Ada',
        payment: { create: { bankRef: 'MOCK-1' } },
      },
    };
    const { where, data } = encryptArgs(args);

    expect(where).toEqual({ id: 1 });
    expect(data.name).toBe('Ada');
    expect(data.createdAt).toBe(createdAt);
    expect(decrypt(data.cardLast4)).toBe('4242');
    expect(decrypt(data.homeAddress.set)).toBe('Test St 1');
    expect(decrypt(data.payment.create.bankRef)).toBe('MOCK-1');
    //the caller's object is left as it was
    expect(args.data.cardLast4).toBe('4242');
  });

  //test 7: nested results come back readable
  it('decrypts results, also inside relations', () => {
    const result = decryptResult([
      { id: 1, taxId: null, orders: [{ deliveryAddress: encrypt('Test St 1') }] },
    ]);
    expect(result).toEqual([{ id: 1, taxId: null, orders: [{ deliveryAddress: 'Test St 1' }] }]);
  });
});
