//encrypts sensitive values before they are saved (requirement 17)
//AES-256-GCM: a random iv for every value, and an auth tag that detects changed data
const crypto = require('crypto');

//marks an encrypted value, v1 leaves room to change the key or the method later
const PREFIX = 'enc:v1:';
const IV_BYTES = 12;
const TAG_BYTES = 16;

//the key is 32 bytes written as 64 hex characters, kept in .env and never in the code
function getKey() {
  const hex = process.env.DATA_ENCRYPTION_KEY;
  if (!/^[0-9a-fA-F]{64}$/.test(hex || '')) {
    throw new Error('DATA_ENCRYPTION_KEY must be set to 64 hex characters, see .env.example');
  }
  return Buffer.from(hex, 'hex');
}

function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

//stored as enc:v1:iv:tag:ciphertext
function encrypt(text) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64'));
  return PREFIX + parts.join(':');
}

//values saved before encryption was added have no prefix and are returned as they are
function decrypt(value) {
  if (!isEncrypted(value)) return value;

  const [iv, tag, data] = value
    .slice(PREFIX.length)
    .split(':')
    .map((part) => Buffer.from(part, 'base64'));
  //a fixed tag length, so a shortened tag is never accepted
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv, {
    authTagLength: TAG_BYTES,
  });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt, isEncrypted, getKey };
