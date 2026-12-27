const express = require('express');
const router = express.Router();
const authController = require('./auth.controller');
const validate = require('../../middlewares/validate');
const { authenticate } = require('../../middlewares/auth');
const rateLimit = require('../../middlewares/rateLimit');

//at most 10 failed logins and 20 sign-ups per ip address every 15 minutes
//this stops scripts from guessing passwords or creating many accounts
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessful: true,
  message: 'Too many failed login attempts, please try again in a few minutes',
});
const registerLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many sign-ups from this address, please try again later',
});

//bcrypt only uses the first 72 bytes of a password, so longer ones are rejected
//this is counted in bytes, not characters, because letters like "ğ" take 2 bytes
const MAX_PASSWORD_BYTES = 72;

//no space at the start or end, so a password made only of spaces is rejected too
//spaces inside the password are still allowed
const PASSWORD_EDGES = /^\S(?:[\s\S]*\S)?$/;

//at least one letter and one number, letters from any language count
const PASSWORD_MIX = /^(?=.*\p{L})(?=.*\d)/su;

//names start with a letter and may then have letters, spaces, apostrophes and hyphens
//\p{L} covers turkish letters like ç, ğ, ı, ö, ş, ü
const NAME_PATTERN = /^\p{L}[\p{L} '-]*$/u;
const NAME_MESSAGE = 'can only contain letters, spaces, apostrophes and hyphens';

//turkish tax numbers have 10 digits, turkish id numbers have 11
const TAX_ID_PATTERN = /^\d{10,11}$/;

//rules for registering, all fields are required for customers (requirement 10)
//text is trimmed by the validator, so values made of only spaces count as missing
const registerRules = {
  body: {
    name: {
      required: true,
      type: 'string',
      maxLength: 100,
      pattern: NAME_PATTERN,
      patternMessage: `name ${NAME_MESSAGE}`,
    },
    lastname: {
      required: true,
      type: 'string',
      maxLength: 100,
      pattern: NAME_PATTERN,
      patternMessage: `lastname ${NAME_MESSAGE}`,
    },
    email: { required: true, type: 'email', maxLength: 254 },
    //trim is off because spaces in a password are on purpose
    password: {
      required: true,
      type: 'string',
      minLength: 8,
      maxBytes: MAX_PASSWORD_BYTES,
      trim: false,
      pattern: PASSWORD_EDGES,
      patternMessage: 'password can not start or end with a space',
      checks: [
        { pattern: PASSWORD_MIX, message: 'password must have at least one letter and one number' },
      ],
    },
    taxId: {
      required: true,
      type: 'string',
      pattern: TAX_ID_PATTERN,
      patternMessage: 'taxId must be 10 or 11 digits',
    },
    homeAddress: {
      required: true,
      type: 'string',
      minLength: 10,
      maxLength: 300,
      multiline: true,
    },
  },
};

//rules for logging in, only the format is checked here, the password itself is checked by bcrypt
const loginRules = {
  body: {
    email: { required: true, type: 'email', maxLength: 254 },
    password: { required: true, type: 'string', maxBytes: MAX_PASSWORD_BYTES, trim: false },
  },
};

router.post('/logout', authenticate, authController.logout);

router.post('/register', registerLimit, validate(registerRules), authController.register);
router.post('/login', loginLimit, validate(loginRules), authController.login);

module.exports = router;
//exported so tests can reset the counts between cases
module.exports.limits = { loginLimit, registerLimit };
