//tests for the chat attachment check (SCRUM-84), with fake uploaded files
//each file is a small buffer that starts with the real bytes of that file type

const {
  validateChatAttachment,
  detectFileType,
  ATTACHMENT_TYPES,
  CHAT_UPLOAD_LIMITS,
} = require('../src/middlewares/chatAttachment');

const MB = 1024 * 1024;

//the first bytes of each allowed file type
const SAMPLES = {
  jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]),
  gif: Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'),
  webp: Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBPVP8 ')]),
  pdf: Buffer.from('%PDF-1.7\n%\xe2\xe3', 'latin1'),
  mp4: Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom\x00\x00\x02\x00')]),
  webm: Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]),
    Buffer.from('B\x82\x84webm', 'latin1'),
  ]),
};

//a file of exactly `bytes` bytes that starts with a real header
function withSize(header, bytes) {
  return Buffer.concat([header, Buffer.alloc(bytes - header.length)]);
}

//runs the middleware on a fake upload and returns what it passed to next()
function check(buffer, extra = {}) {
  const req = {
    file: buffer && {
      buffer,
      size: buffer.length,
      originalname: 'upload.bin',
      mimetype: 'application/octet-stream',
      ...extra,
    },
  };
  const next = jest.fn();
  validateChatAttachment(req, {}, next);
  return { req, err: next.mock.calls[0][0], next };
}

describe('detect the real file type', () => {
  //test 1: every allowed type is recognised from its first bytes
  it.each([
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['gif', 'image/gif'],
    ['webp', 'image/webp'],
    ['pdf', 'application/pdf'],
    ['mp4', 'video/mp4'],
    ['webm', 'video/webm'],
  ])('recognises %s', (name, mimeType) => {
    expect(detectFileType(SAMPLES[name])).toBe(mimeType);
  });

  //test 2: files that are not allowed are not recognised, whatever they are called
  it.each([
    ['a windows program', Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'latin1')],
    ['an html page', Buffer.from('<!DOCTYPE html><script>')],
    ['an svg image (can contain scripts)', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')],
    ['a zip file', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])],
    [
      'an iphone heic photo',
      Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic')]),
    ],
    [
      'a quicktime .mov video',
      Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from('ftypqt  ')]),
    ],
    [
      'a matroska .mkv video',
      Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        Buffer.from('B\x82\x88matroska', 'latin1'),
      ]),
    ],
    ['a wav file (RIFF but not WEBP)', Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1')],
    ['a file too short to have a header', Buffer.from([0xff, 0xd8])],
  ])('does not accept %s', (name, buffer) => {
    expect(detectFileType(buffer)).toBeNull();
  });
});

describe('validate a chat attachment', () => {
  //test 3: a valid file passes and the checked type and extension are given to the next step
  it('accepts a valid image and gives the real type and extension', () => {
    const { req, err, next } = check(SAMPLES.png);
    expect(next).toHaveBeenCalledWith();
    expect(err).toBeUndefined();
    expect(req.attachment).toEqual({
      mimeType: 'image/png',
      extension: 'png',
      kind: 'image',
      size: SAMPLES.png.length,
    });
  });

  //test 4: the type comes from the contents, not from the name or the browser
  it('rejects a program renamed to photo.jpg with an image type', () => {
    const { err, req } = check(Buffer.from('MZ\x90\x00\x03\x00', 'latin1'), {
      originalname: 'photo.jpg',
      mimetype: 'image/jpeg',
    });
    expect(err).toMatchObject({
      status: 400,
      message: 'Only images (JPG, PNG, GIF, WEBP), PDFs and videos (MP4, WEBM) can be attached',
    });
    expect(req.attachment).toBeUndefined();
  });

  //test 5: a real image with the wrong name is saved with its real extension
  it('uses the real type when a png is named photo.jpg', () => {
    const { req } = check(SAMPLES.png, { originalname: 'photo.jpg', mimetype: 'image/jpeg' });
    expect(req.attachment).toMatchObject({ mimeType: 'image/png', extension: 'png' });
  });

  //test 6: no file, or an empty one, gives a clear message
  it('asks for a file when none was sent', () => {
    expect(check(undefined).err).toMatchObject({ status: 400, message: 'Choose a file to attach' });
  });

  //test 7: an empty file is rejected
  it('rejects an empty file', () => {
    expect(check(Buffer.alloc(0)).err).toMatchObject({ status: 400, message: 'The file is empty' });
  });

  //test 8: each kind of file has its own size limit, exactly at the limit is still allowed
  it.each([
    ['jpeg', 5 * MB, 'Images can be at most 5 MB'],
    ['webp', 5 * MB, 'Images can be at most 5 MB'],
    ['pdf', 10 * MB, 'PDFs can be at most 10 MB'],
    ['mp4', 25 * MB, 'Videos can be at most 25 MB'],
  ])('allows a %s of exactly %i bytes but not one byte more', (name, limit, message) => {
    expect(check(withSize(SAMPLES[name], limit)).err).toBeUndefined();
    expect(check(withSize(SAMPLES[name], limit + 1)).err).toMatchObject({ status: 400, message });
  });

  //test 9: a pdf over the image limit is fine, limits follow the real type
  it('allows a 6 MB pdf, which would be too big for an image', () => {
    expect(check(withSize(SAMPLES.pdf, 6 * MB)).err).toBeUndefined();
    expect(check(withSize(SAMPLES.png, 6 * MB)).err).toMatchObject({
      message: 'Images can be at most 5 MB',
    });
  });

  //test 10: the size checked is what was really received, not a size the client claims
  it('checks the real size, not the size reported with the file', () => {
    const big = withSize(SAMPLES.jpeg, 5 * MB + 1);
    expect(check(big, { size: 100 }).err).toMatchObject({ message: 'Images can be at most 5 MB' });
  });
});

describe('limits for multer', () => {
  //test 11: multer gets one file and the largest allowed size, so nothing bigger is kept in memory
  it('allows one file up to the largest attachment size', () => {
    const largest = Math.max(...Object.values(ATTACHMENT_TYPES).map((t) => t.maxBytes));
    expect(CHAT_UPLOAD_LIMITS).toEqual({ fileSize: largest, files: 1 });
    expect(largest).toBe(25 * MB);
  });
});
