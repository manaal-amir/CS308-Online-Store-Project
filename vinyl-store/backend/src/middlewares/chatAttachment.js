//checks a file attached to a support chat message before it is saved (requirements 13 and 17)
//the type comes from the file's first bytes (its "magic number"), never from its name or the browser,
//so a program renamed to photo.jpg is still rejected

const MB = 1024 * 1024;

//the file types customers and agents can send, with their size limit
const ATTACHMENT_TYPES = {
  'image/jpeg': { extension: 'jpg', kind: 'image', maxBytes: 5 * MB },
  'image/png': { extension: 'png', kind: 'image', maxBytes: 5 * MB },
  'image/gif': { extension: 'gif', kind: 'image', maxBytes: 5 * MB },
  'image/webp': { extension: 'webp', kind: 'image', maxBytes: 5 * MB },
  'application/pdf': { extension: 'pdf', kind: 'pdf', maxBytes: 10 * MB },
  'video/mp4': { extension: 'mp4', kind: 'video', maxBytes: 25 * MB },
  'video/webm': { extension: 'webm', kind: 'video', maxBytes: 25 * MB },
};

//the biggest file of any type, multer stops anything larger before it fills the server's memory
const MAX_ATTACHMENT_BYTES = 25 * MB;

//limits to give multer: multer({ storage: multer.memoryStorage(), limits: CHAT_UPLOAD_LIMITS })
//one file per message, and nothing bigger than the largest allowed type
const CHAT_UPLOAD_LIMITS = { fileSize: MAX_ATTACHMENT_BYTES, files: 1 };

//the size limits as people read them, used in error messages
const LIMIT_MESSAGES = {
  image: 'Images can be at most 5 MB',
  pdf: 'PDFs can be at most 10 MB',
  video: 'Videos can be at most 25 MB',
};

const UNSUPPORTED_MESSAGE =
  'Only images (JPG, PNG, GIF, WEBP), PDFs and videos (MP4, WEBM) can be attached';

//mp4 files start with a box called "ftyp" followed by a brand, these brands are mp4 videos
//others like "heic" (iphone photos) or "qt  " (quicktime .mov) also use ftyp but are not mp4
const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'dash',
  'MSNV',
]);

//true if the buffer has these bytes at this position
function startsWith(buffer, bytes, offset = 0) {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, i) => buffer[offset + i] === byte);
}

//the text of some bytes, used for signatures that are plain letters like %PDF or ftyp
function ascii(buffer, start, end) {
  return buffer.subarray(start, end).toString('latin1');
}

//works out the real type from the file's first bytes, returns a mime type or null if not allowed
function detectFileType(buffer) {
  if (!buffer || buffer.length < 4) return null;

  //jpeg: FF D8 FF
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  //png: 89 P N G \r \n 1A \n
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  //gif: GIF87a or GIF89a
  const start = ascii(buffer, 0, 6);
  if (start === 'GIF87a' || start === 'GIF89a') return 'image/gif';
  //webp: RIFF, 4 bytes of size, then WEBP
  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 12) === 'WEBP') return 'image/webp';
  //pdf: %PDF-
  if (ascii(buffer, 0, 5) === '%PDF-') return 'application/pdf';
  //mp4: 4 bytes of size, ftyp, then a brand from the list above
  if (ascii(buffer, 4, 8) === 'ftyp' && MP4_BRANDS.has(ascii(buffer, 8, 12))) return 'video/mp4';
  //webm: the EBML header 1A 45 DF A3, with "webm" as the document type near the start
  //plain matroska (.mkv) has the same header but says "matroska", so it is not accepted
  if (startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3]) && ascii(buffer, 0, 64).includes('webm')) {
    return 'video/webm';
  }
  return null;
}

//creates a 400 error, the error handler sends its message to the user
function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

//express middleware, it goes right after multer's upload.single('file') so req.file exists
//on success req.attachment has the checked type and the extension to save the file with
//never use the uploaded file name for the saved file, only req.attachment.extension
function validateChatAttachment(req, res, next) {
  const file = req.file;
  if (!file || !file.buffer) {
    return next(badRequest('Choose a file to attach'));
  }
  if (file.size === 0 || file.buffer.length === 0) {
    return next(badRequest('The file is empty'));
  }

  const mimeType = detectFileType(file.buffer);
  if (!mimeType) {
    return next(badRequest(UNSUPPORTED_MESSAGE));
  }

  const rules = ATTACHMENT_TYPES[mimeType];
  //the real size of what was received, not a size the client claims
  const size = file.buffer.length;
  if (size > rules.maxBytes) {
    return next(badRequest(LIMIT_MESSAGES[rules.kind]));
  }

  req.attachment = { mimeType, extension: rules.extension, kind: rules.kind, size };
  return next();
}

module.exports = {
  validateChatAttachment,
  detectFileType,
  ATTACHMENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  CHAT_UPLOAD_LIMITS,
};
