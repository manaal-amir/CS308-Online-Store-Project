//simple email pattern: something@something.something with no spaces
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

//plain decimal numbers only, e.g. "5", "-2", "19.99" (blocks things like "0x10" or "1e3")
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;

//characters that are never real text: control characters other than tab and line breaks
//(a null byte even makes postgres fail with a 500) and the direction overrides that can make
//a comment or a name show different text than what is really stored
//the control characters are matched on purpose, so the no-control-regex lint rule is off here
const FORBIDDEN_CHARACTERS =
  //oxlint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

//line breaks are only allowed in fields marked multiline, like addresses and comments
const LINE_BREAK = /[\r\n]/;

//checks one value against its rules, returns an error message or null if it is valid
function checkField(name, value, rules) {
  //treat undefined, null and empty strings as missing
  const missing = value === undefined || value === null || value === '';

  if (missing) {
    //missing is only a problem if the field is required
    return rules.required ? `${name} is required` : null;
  }

  //check the type first, other rules only make sense if the type is right
  if (rules.type === 'string' && typeof value !== 'string') {
    return `${name} must be a string`;
  }
  if (rules.type === 'integer' && !Number.isInteger(value)) {
    return `${name} must be an integer`;
  }
  if (rules.type === 'number' && (typeof value !== 'number' || Number.isNaN(value))) {
    return `${name} must be a number`;
  }
  if (rules.type === 'boolean' && typeof value !== 'boolean') {
    return `${name} must be true or false`;
  }
  if (rules.type === 'email' && (typeof value !== 'string' || !EMAIL_PATTERN.test(value))) {
    return `${name} must be a valid email`;
  }

  //sanitizing: text with hidden characters is rejected instead of being saved
  if (typeof value === 'string') {
    if (FORBIDDEN_CHARACTERS.test(value)) {
      return `${name} contains characters that are not allowed`;
    }
    if (!rules.multiline && LINE_BREAK.test(value)) {
      return `${name} must be on one line`;
    }
  }

  //number limits, e.g. quantity must be at least 1
  if (rules.min !== undefined && value < rules.min) {
    return `${name} must be at least ${rules.min}`;
  }
  if (rules.max !== undefined && value > rules.max) {
    return `${name} must be at most ${rules.max}`;
  }

  //at most this many digits after the decimal point, e.g. maxDecimals: 2 for prices
  //rounding with toFixed and comparing avoids float problems, so 19.99 passes and 1.999 fails
  if (
    rules.maxDecimals !== undefined &&
    typeof value === 'number' &&
    Number(value.toFixed(rules.maxDecimals)) !== value
  ) {
    return `${name} must have at most ${rules.maxDecimals} decimal places`;
  }

  //value must be one of a fixed list, e.g. sort must be 'price' or 'popularity'
  if (rules.enum && !rules.enum.includes(value)) {
    return `${name} must be one of: ${rules.enum.join(', ')}`;
  }

  //value must match a custom pattern, e.g. taxId must be 10 or 11 digits
  if (rules.pattern && (typeof value !== 'string' || !rules.pattern.test(value))) {
    return rules.patternMessage || `${name} has an invalid format`;
  }

  //string length limits, e.g. password must be at least 8 characters
  if (rules.minLength !== undefined && value.length < rules.minLength) {
    return `${name} must be at least ${rules.minLength} characters`;
  }
  if (rules.maxLength !== undefined && value.length > rules.maxLength) {
    return `${name} must be at most ${rules.maxLength} characters`;
  }

  //size limit in bytes, letters like "ğ" or emojis take more than 1 byte each
  //e.g. bcrypt only uses the first 72 bytes of a password
  if (rules.maxBytes !== undefined && Buffer.byteLength(value, 'utf8') > rules.maxBytes) {
    return `${name} is too long`;
  }

  //extra checks that need their own message, e.g. a password needs a letter and a number
  //each one is { pattern, message } and they run in order
  if (rules.checks) {
    for (const check of rules.checks) {
      if (!check.pattern.test(value)) {
        return check.message;
      }
    }
  }

  //every rule passed
  return null;
}

//cleans a value before checking it
function prepare(value, rules) {
  //remove spaces at the start and end, so "  " counts as missing and " a@b.com" becomes "a@b.com"
  //set trim: false for fields like passwords where spaces are on purpose
  //NFC writes letters like "ğ" one way only, so the same name typed on two keyboards is the same text
  //passwords are left exactly as typed, or existing passwords would stop matching
  if (typeof value === 'string' && rules.trim !== false) {
    value = value.normalize('NFC').trim();
  }

  //url params and query values always arrive as text, e.g. "5", so turn numeric text into numbers
  const wantsNumber = rules.type === 'integer' || rules.type === 'number';
  if (wantsNumber && typeof value === 'string' && NUMBER_PATTERN.test(value)) {
    return Number(value);
  }

  //query values like ?inStock=true also arrive as text
  if (rules.type === 'boolean' && (value === 'true' || value === 'false')) {
    return value === 'true';
  }

  return value;
}

//builds a middleware from a schema like { body: { quantity: { type: 'integer', min: 1 } } }
//schema can have body, params and query sections
function validate(schema) {
  return (req, res, next) => {
    const errors = [];

    //go through each part of the request that the schema mentions
    for (const location of ['body', 'params', 'query']) {
      const fields = schema[location];
      if (!fields) continue;

      //req.body can be missing if no json was sent, so default to an empty object
      const source = req[location] || {};

      for (const [name, rules] of Object.entries(fields)) {
        //trim text and convert "5" to 5 where a number is expected
        const value = prepare(source[name], rules);
        const message = checkField(name, value, rules);

        if (message) {
          errors.push(message);
        } else if (value !== undefined) {
          //save the cleaned value so the controller gets trimmed text and real numbers
          source[name] = value;
        }
      }

      //put the object back in case it was missing before
      req[location] = source;
    }

    //if anything failed, send one 400 error listing all problems to the error handler
    if (errors.length > 0) {
      const err = new Error(errors.join(', '));
      err.status = 400;
      return next(err);
    }

    //all good, continue to the controller
    next();
  };
}

//checks one value outside a route, e.g. a chat message that arrives through the socket
//returns the cleaned value and an error message, or null when it is valid
function checkValue(name, value, rules) {
  const cleaned = prepare(value, rules);
  return { value: cleaned, error: checkField(name, cleaned, rules) };
}

module.exports = validate;
module.exports.checkValue = checkValue;
