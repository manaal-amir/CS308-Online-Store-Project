//a prisma extension that encrypts the sensitive columns on the way in and decrypts them on the
//way out, so services keep working with normal text and none of them can forget to do it
const { encrypt, decrypt } = require('./encryption');

//card details (Order, Payment) and personal details (User, Order)
//these can not be searched or sorted in the database, every encryption gives a different text
const ENCRYPTED_FIELDS = new Set([
  'cardLast4',
  'paymentRef',
  'bankRef',
  'taxId',
  'homeAddress',
  'deliveryAddress',
]);

//only lists and plain objects are walked into, so dates and decimals stay untouched
function isContainer(value) {
  if (Array.isArray(value)) return true;
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype.constructor.name === 'Object';
}

//returns a copy with `change` applied to every encrypted field, also inside nested relations
function transform(value, change) {
  if (!isContainer(value)) return value;
  if (Array.isArray(value)) return value.map((entry) => transform(entry, change));

  const copy = {};
  for (const [key, entry] of Object.entries(value)) {
    if (ENCRYPTED_FIELDS.has(key) && typeof entry === 'string') {
      copy[key] = change(entry);
    } else if (ENCRYPTED_FIELDS.has(key) && typeof entry?.set === 'string') {
      //the long form of an update: { homeAddress: { set: 'x' } }
      copy[key] = { set: change(entry.set) };
    } else {
      copy[key] = transform(entry, change);
    }
  }
  return copy;
}

//only the parts of a query that write data are encrypted, where and select are left as they are
function encryptArgs(args) {
  if (!args) return args;
  const copy = { ...args };
  for (const part of ['data', 'create', 'update']) {
    if (copy[part] !== undefined) copy[part] = transform(copy[part], encrypt);
  }
  return copy;
}

const decryptResult = (result) => transform(result, decrypt);

const fieldEncryption = {
  name: 'fieldEncryption',
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        return decryptResult(await query(encryptArgs(args)));
      },
    },
  },
};

module.exports = { fieldEncryption, encryptArgs, decryptResult, ENCRYPTED_FIELDS };
