//these tests send real http requests to the auth routes, but with a fake service
//they check that bad input is stopped with a 400 before it reaches the service (SCRUM-96, SCRUM-97)
const express = require('express');
const request = require('supertest');

//replace the service with fake functions, so no database is needed
jest.mock('../src/modules/auth/auth.service', () => ({
  register: jest.fn(),
  login: jest.fn(),
}));
const authService = require('../src/modules/auth/auth.service');
const authRoutes = require('../src/modules/auth/auth.routes');
const errorHandler = require('../src/middlewares/errorHandler');

//a small app with only the auth routes and the error handler
const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use(errorHandler);

//a valid registration, each test changes one field
const validUser = {
  name: 'Ayesha',
  lastname: 'Musharaf',
  email: 'ayesha@example.com',
  password: 'Vinyl1234!',
  taxId: '12345678901',
  homeAddress: 'Orta Mahalle, Tuzla, Istanbul',
};

//sends a registration with some fields replaced
function register(changes) {
  return request(app)
    .post('/api/auth/register')
    .send({ ...validUser, ...changes });
}

beforeEach(() => {
  jest.resetAllMocks();
  //every test starts with empty rate limit counts
  authRoutes.limits.loginLimit.reset();
  authRoutes.limits.registerLimit.reset();
  authService.register.mockResolvedValue({ id: 1, email: validUser.email, role: 'CUSTOMER' });
  authService.login.mockResolvedValue({ token: 'abc', user: { id: 1 } });
});

describe('POST /api/auth/register', () => {
  //test 1: a valid registration reaches the service and returns 201
  it('accepts a valid registration', async () => {
    const res = await register({});
    expect(res.status).toBe(201);
    expect(authService.register).toHaveBeenCalledWith(validUser);
  });

  //test 2: an invalid email format is rejected (SCRUM-96)
  it('rejects an invalid email', async () => {
    const res = await register({ email: 'notanemail' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'email must be a valid email' });
    expect(authService.register).not.toHaveBeenCalled();
  });

  //test 3: a password shorter than 8 characters is rejected (SCRUM-96)
  it('rejects a short password', async () => {
    const res = await register({ password: 'a' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'password must be at least 8 characters' });
  });

  //test 4: a password longer than bcrypt can use is rejected
  it('rejects a password longer than 72 characters', async () => {
    const res = await register({ password: 'a'.repeat(73) });
    expect(res.status).toBe(400);
  });

  //test 5: a number as the password gives 400, not a 500 crash (SCRUM-97)
  it('rejects a number as the password', async () => {
    const res = await register({ password: 12345678 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'password must be a string' });
    expect(authService.register).not.toHaveBeenCalled();
  });

  //test 6: fields made of only spaces count as missing (SCRUM-96)
  it('rejects tax id and address made of only spaces', async () => {
    const res = await register({ taxId: '   ', homeAddress: '  ' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'taxId is required, homeAddress is required' });
  });

  //test 7: every missing field is listed in one message
  it('lists all missing fields', async () => {
    const res = await request(app).post('/api/auth/register').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(
      'name is required, lastname is required, email is required, password is required, taxId is required, homeAddress is required'
    );
  });

  //test 8: text is trimmed, but spaces inside the password are kept
  it('trims text fields but not the password', async () => {
    await register({ name: '  Ayesha ', password: 'Vinyl 1234!' });
    expect(authService.register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ayesha', password: 'Vinyl 1234!' })
    );
  });
});

describe('POST /api/auth/login', () => {
  //test 9: a valid login reaches the service
  it('accepts a valid login', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'whatever1' });
    expect(res.status).toBe(200);
    expect(authService.login).toHaveBeenCalledWith({ email: 'a@b.com', password: 'whatever1' });
  });

  //test 10: a number as the password gives 400, not a 500 crash (SCRUM-97)
  it('rejects a number as the password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 123 });
    expect(res.status).toBe(400);
    expect(authService.login).not.toHaveBeenCalled();
  });

  //test 11: an object instead of an email is rejected before reaching the database
  it('rejects an email that is not text', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { contains: '@' }, password: 'x' });
    expect(res.status).toBe(400);
    expect(authService.login).not.toHaveBeenCalled();
  });
});

describe('password size and invalid json', () => {
  //test 12: a password under 72 characters but over 72 bytes is rejected, bcrypt would cut it off
  it('rejects a password longer than 72 bytes', async () => {
    const res = await register({ password: 'ğ'.repeat(40) });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'password is too long' });
    expect(authService.register).not.toHaveBeenCalled();
  });

  //test 13: invalid json gets a clean 400 through the error handler
  it('rejects invalid json with a clean message', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "a@b.com",}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON body' });
  });
});

//SCRUM-279: stricter sign-up rules for passwords, names, tax id and address
describe('sign-up field formats (SCRUM-279)', () => {
  //test 14: a password made of only spaces is rejected, not saved
  it('rejects a password of only spaces', async () => {
    const res = await register({ password: '          ' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'password can not start or end with a space' });
    expect(authService.register).not.toHaveBeenCalled();
  });

  //test 15: a space at the start or end of the password is rejected
  it.each([' Vinyl1234!', 'Vinyl1234! '])('rejects the password "%s"', async (password) => {
    const res = await register({ password });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'password can not start or end with a space' });
  });

  //test 16: the password needs a letter and a number
  it.each(['abcdefgh', '12345678', '!!!!!!!!'])(
    'rejects the weak password "%s"',
    async (password) => {
      const res = await register({ password });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'password must have at least one letter and one number' });
    }
  );

  //test 17: turkish letters count as letters in a password
  it('accepts a password with turkish letters and a number', async () => {
    const res = await register({ password: 'şifreğüçö1' });
    expect(res.status).toBe(201);
  });

  //test 18: the tax id must be 10 or 11 digits
  it.each(['1', '123456789', '123456789012', '12345abcde', '12345 67890'])(
    'rejects the tax id "%s"',
    async (taxId) => {
      const res = await register({ taxId });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'taxId must be 10 or 11 digits' });
    }
  );

  //test 19: 10 digit tax numbers and 11 digit id numbers both pass
  it.each(['1234567890', '12345678901'])('accepts the tax id "%s"', async (taxId) => {
    const res = await register({ taxId });
    expect(res.status).toBe(201);
  });

  //test 20: names with digits, symbols or markup are rejected
  it.each(['Ayesha1', '<script>', '-Ayesha', "'Ayesha", '@yesha'])(
    'rejects the name "%s"',
    async (name) => {
      const res = await register({ name });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        error: 'name can only contain letters, spaces, apostrophes and hyphens',
      });
    }
  );

  //test 21: real names with turkish letters, spaces, hyphens and apostrophes pass
  it.each(['Çağla', 'Ayşe Gül', 'Jean-Luc', "O'Brien", 'İlkay'])(
    'accepts the name "%s"',
    async (name) => {
      const res = await register({ name, lastname: name });
      expect(res.status).toBe(201);
    }
  );

  //test 22: the last name follows the same rule
  it('rejects a last name with digits', async () => {
    const res = await register({ lastname: 'Musharaf2' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'lastname can only contain letters, spaces, apostrophes and hyphens',
    });
  });

  //test 23: an address that is too short to deliver to is rejected
  it('rejects a home address shorter than 10 characters', async () => {
    const res = await register({ homeAddress: 'X' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'homeAddress must be at least 10 characters' });
  });

  //test 24: login does not use the sign-up rules, so older passwords still work
  it('does not apply sign-up password rules to login', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: ' old password ' });
    expect(res.status).toBe(200);
    expect(authService.login).toHaveBeenCalledWith({
      email: 'a@b.com',
      password: ' old password ',
    });
  });
});

describe('rate limits on login and sign-up', () => {
  //test 25: after 10 failed logins the next one is refused with 429
  it('blocks an address after 10 failed logins', async () => {
    const wrong = Object.assign(new Error('Invalid credentials'), { status: 401 });
    authService.login.mockRejectedValue(wrong);
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'a@b.com', password: 'nope1234' });
      expect(res.status).toBe(401);
    }
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'nope1234' });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
    expect(authService.login).toHaveBeenCalledTimes(10);
  });

  //test 26: logins that work are not counted, so a busy user is never locked out
  it('does not count successful logins', async () => {
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'a@b.com', password: 'whatever1' });
      expect(res.status).toBe(200);
    }
  });

  //test 27: more than 20 sign-ups from one address are refused
  it('blocks an address after 20 sign-ups', async () => {
    for (let i = 0; i < 20; i += 1) {
      await register({ email: `user${i}@example.com` });
    }
    const res = await register({ email: 'one.more@example.com' });
    expect(res.status).toBe(429);
  });

  //test 28: RATE_LIMIT=off turns the limit off for local test runs
  it('can be turned off with RATE_LIMIT=off', async () => {
    process.env.RATE_LIMIT = 'off';
    try {
      for (let i = 0; i < 22; i += 1) {
        await register({ email: `user${i}@example.com` });
      }
      const res = await register({ email: 'one.more@example.com' });
      expect(res.status).toBe(201);
    } finally {
      delete process.env.RATE_LIMIT;
    }
  });
});
