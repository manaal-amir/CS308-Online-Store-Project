//import the middleware we are testing
const validate = require('../src/middlewares/validate');

//runs a validator on a fake request and returns what was passed to next()
function run(schema, req) {
  const next = jest.fn();
  validate(schema)(req, {}, next);
  //next() with no argument means valid, next(err) means invalid
  return next.mock.calls[0][0];
}

//schema similar to what the cart add route will use
const cartSchema = {
  body: {
    productId: { required: true, type: 'integer', min: 1 },
    quantity: { required: true, type: 'integer', min: 1 },
  },
};

describe('validate middleware', () => {
  //test 1: valid input should go straight to the controller
  it('calls next() with no error for valid input', () => {
    const err = run(cartSchema, { body: { productId: 3, quantity: 2 } });
    expect(err).toBeUndefined();
  });

  //test 2: a missing required field gives a 400
  it('rejects a missing required field', () => {
    const err = run(cartSchema, { body: { quantity: 2 } });
    expect(err.status).toBe(400);
    expect(err.message).toBe('productId is required');
  });

  //test 3: all problems are listed together, not just the first one
  it('lists every invalid field in one message', () => {
    const err = run(cartSchema, { body: {} });
    expect(err.message).toBe('productId is required, quantity is required');
  });

  //test 4: a missing body is treated as empty instead of crashing
  it('handles a request with no body', () => {
    const err = run(cartSchema, {});
    expect(err.status).toBe(400);
  });

  //test 5: decimals are not accepted where an integer is expected
  it('rejects a decimal where an integer is required', () => {
    const err = run(cartSchema, { body: { productId: 3, quantity: 1.5 } });
    expect(err.message).toBe('quantity must be an integer');
  });

  //test 6: numbers below the minimum are rejected
  it('rejects a value below min', () => {
    const err = run(cartSchema, { body: { productId: 3, quantity: 0 } });
    expect(err.message).toBe('quantity must be at least 1');
  });

  //test 7: numbers above the maximum are rejected
  it('rejects a value above max', () => {
    const schema = { body: { rating: { type: 'integer', min: 1, max: 5 } } };
    const err = run(schema, { body: { rating: 6 } });
    expect(err.message).toBe('rating must be at most 5');
  });

  //test 8: url params arrive as text and are converted to numbers
  it('converts numeric params to numbers', () => {
    const req = { params: { id: '42' } };
    const err = run({ params: { id: { required: true, type: 'integer' } } }, req);
    expect(err).toBeUndefined();
    expect(req.params.id).toBe(42);
  });

  //test 9: text that is not a number is rejected
  it('rejects non numeric params', () => {
    const err = run(
      { params: { id: { required: true, type: 'integer' } } },
      { params: { id: 'abc' } }
    );
    expect(err.message).toBe('id must be an integer');
  });

  //test 10: emails must have a valid format
  it('rejects an invalid email', () => {
    const err = run(
      { body: { email: { required: true, type: 'email' } } },
      { body: { email: 'not-an-email' } }
    );
    expect(err.message).toBe('email must be a valid email');
  });

  //test 11: strings shorter than minLength are rejected
  it('rejects a string shorter than minLength', () => {
    const schema = { body: { password: { required: true, type: 'string', minLength: 8 } } };
    const err = run(schema, { body: { password: 'abc' } });
    expect(err.message).toBe('password must be at least 8 characters');
  });

  //test 12: optional fields can be left out
  it('allows optional fields to be missing', () => {
    const schema = { query: { sort: { type: 'string' } } };
    const err = run(schema, { query: {} });
    expect(err).toBeUndefined();
  });

  //test 13: text with only spaces counts as missing
  it('treats whitespace only text as missing', () => {
    const schema = { body: { name: { required: true, type: 'string' } } };
    const err = run(schema, { body: { name: '   ' } });
    expect(err.message).toBe('name is required');
  });

  //test 14: text is trimmed before it reaches the controller
  it('trims text values', () => {
    const req = { body: { email: '  a@b.com ' } };
    const err = run({ body: { email: { required: true, type: 'email' } } }, req);
    expect(err).toBeUndefined();
    expect(req.body.email).toBe('a@b.com');
  });

  //test 15: trim can be turned off, e.g. for passwords
  it('does not trim when trim is false', () => {
    const req = { body: { password: ' secret12 ' } };
    run({ body: { password: { type: 'string', trim: false } } }, req);
    expect(req.body.password).toBe(' secret12 ');
  });

  //test 16: values outside an allowed list are rejected
  it('rejects a value not in enum', () => {
    const schema = { query: { sort: { type: 'string', enum: ['price', 'popularity'] } } };
    const err = run(schema, { query: { sort: 'name' } });
    expect(err.message).toBe('sort must be one of: price, popularity');
  });

  //test 17: values must match a custom pattern
  it('rejects a value that does not match pattern', () => {
    const schema = {
      body: {
        taxId: {
          required: true,
          type: 'string',
          pattern: /^\d{10,11}$/,
          patternMessage: 'taxId must be 10 or 11 digits',
        },
      },
    };
    const err = run(schema, { body: { taxId: '12ab' } });
    expect(err.message).toBe('taxId must be 10 or 11 digits');
  });

  //test 18: hex or scientific notation is not accepted as a number
  it('rejects unusual number formats like hex', () => {
    const err = run(
      { params: { id: { required: true, type: 'integer' } } },
      { params: { id: '0x10' } }
    );
    expect(err.message).toBe('id must be an integer');
  });

  //test 19: "true" and "false" in the query become real booleans
  it('converts boolean text in the query', () => {
    const req = { query: { inStock: 'true' } };
    const err = run({ query: { inStock: { type: 'boolean' } } }, req);
    expect(err).toBeUndefined();
    expect(req.query.inStock).toBe(true);
  });

  //test 20: maxBytes counts bytes, so 40 letters like "ğ" (80 bytes) are too long for 72 bytes
  it('rejects text that is too long in bytes', () => {
    const schema = { body: { password: { type: 'string', maxBytes: 72, trim: false } } };
    expect(run(schema, { body: { password: 'ğ'.repeat(40) } }).message).toBe(
      'password is too long'
    );
    expect(run(schema, { body: { password: 'a'.repeat(72) } })).toBeUndefined();
  });

  //test 21: maxDecimals rejects extra decimal places without float mistakes like 19.99
  it('limits the number of decimal places', () => {
    const schema = { body: { price: { type: 'number', maxDecimals: 2 } } };
    for (const price of [19.99, 0.1, 0.07, 5, 99999999.99]) {
      expect(run(schema, { body: { price } })).toBeUndefined();
    }
    expect(run(schema, { body: { price: 1.999 } }).message).toBe(
      'price must have at most 2 decimal places'
    );
  });
  //test 22: a null byte would make postgres fail with a 500, so it is a 400 instead
  it('rejects text with a null byte or other control characters', () => {
    const schema = { body: { name: { type: 'string' } } };
    for (const name of ['Ada\u0000', 'A\u0007da', 'Ada\u001b[31m', 'Ada\u007f']) {
      expect(run(schema, { body: { name } }).message).toBe(
        'name contains characters that are not allowed'
      );
    }
  });

  //test 23: direction overrides can make a comment show different text than what is stored
  it('rejects direction override characters', () => {
    const schema = { body: { content: { type: 'string', multiline: true } } };
    expect(run(schema, { body: { content: 'great \u202Eecord' } }).message).toBe(
      'content contains characters that are not allowed'
    );
  });

  //test 24: names and other one-line fields can't hide extra lines
  it('rejects line breaks in fields that are not multiline', () => {
    const schema = { body: { name: { type: 'string' } } };
    expect(run(schema, { body: { name: 'Ada\nLovelace' } }).message).toBe(
      'name must be on one line'
    );
    expect(run(schema, { body: { name: 'Ada\r\nLovelace' } }).message).toBe(
      'name must be on one line'
    );
  });

  //test 25: addresses and comments keep their line breaks, tabs are fine everywhere
  it('keeps line breaks in multiline fields and allows tabs', () => {
    const schema = {
      body: { address: { type: 'string', multiline: true }, name: { type: 'string' } },
    };
    const req = { body: { address: 'Line 1\nLine 2\r\nLine 3', name: 'Ada\tL.' } };
    expect(run(schema, req)).toBeUndefined();
    expect(req.body.address).toBe('Line 1\nLine 2\r\nLine 3');
  });

  //test 26: the same letter typed two ways is saved the same way
  it('normalizes text so composed and decomposed letters match', () => {
    const schema = { body: { name: { type: 'string' } } };
    //"g" followed by a separate breve accent, the decomposed form of "ğ"
    const req = { body: { name: 'Do\u0067\u0306an' } };
    expect(run(schema, req)).toBeUndefined();
    expect(req.body.name).toBe('Do\u011Fan');
  });

  //test 27: passwords are left exactly as typed, or old passwords would stop matching
  it('does not normalize fields with trim turned off', () => {
    const schema = { body: { password: { type: 'string', trim: false } } };
    const req = { body: { password: 'pa\u0067\u0306ss word ' } };
    expect(run(schema, req)).toBeUndefined();
    expect(req.body.password).toBe('pa\u0067\u0306ss word ');
  });

  //test 28: a value that is not text is still a type error, not a crash
  it('rejects objects and arrays where text is expected', () => {
    const schema = {
      body: { guestToken: { type: 'string' } },
      query: { search: { type: 'string' } },
    };
    const err = run(schema, { body: { guestToken: { not: 'x' } }, query: { search: ['a', 'b'] } });
    expect(err.message).toBe('guestToken must be a string, search must be a string');
  });
});

describe('checkValue', () => {
  //test 29: the same rules can check data that does not come through a route
  it('returns the cleaned value or the error', () => {
    const { checkValue } = validate;
    expect(checkValue('id', '5', { type: 'integer', min: 1 })).toEqual({ value: 5, error: null });
    expect(checkValue('id', 'abc', { type: 'integer', min: 1 }).error).toBe(
      'id must be an integer'
    );
    expect(checkValue('text', '  hi  ', { type: 'string' })).toEqual({ value: 'hi', error: null });
  });
});

describe('checks', () => {
  //test 30: extra checks run in order and each one has its own message
  it('returns the message of the first check that fails', () => {
    const schema = {
      body: {
        code: {
          type: 'string',
          checks: [
            { pattern: /\d/, message: 'code needs a number' },
            { pattern: /[A-Z]/, message: 'code needs a capital letter' },
          ],
        },
      },
    };
    expect(run(schema, { body: { code: 'abc' } }).message).toBe('code needs a number');
    expect(run(schema, { body: { code: 'abc1' } }).message).toBe('code needs a capital letter');
    expect(run(schema, { body: { code: 'Abc1' } })).toBeUndefined();
  });
});
