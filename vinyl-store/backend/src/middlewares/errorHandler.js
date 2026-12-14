//prisma error codes that have a clear meaning for the user, not a hidden server problem
//P2002: a unique field already exists (e.g. two sign ups with the same email at the same moment)
//P2025: the record to update or delete was not found
//P2034: two transactions changed the same rows at once and one was stopped (e.g. busy checkout)
//P2028: a transaction took too long and was cancelled, nothing was saved
const PRISMA_CLIENT_ERRORS = {
  P2002: { status: 409, message: 'This record already exists' },
  P2025: { status: 404, message: 'Record not found' },
  P2034: { status: 409, message: 'Too many changes at the same time, please try again' },
  P2028: { status: 503, message: 'The server is busy, please try again' },
};

//multer (file uploads, e.g. chat attachments) errors that come from what the user sent
//LIMIT_FILE_SIZE: the file is bigger than the largest allowed attachment
//LIMIT_FILE_COUNT and LIMIT_UNEXPECTED_FILE: more than one file, or the file is not in the "file" field
const UPLOAD_ERRORS = {
  LIMIT_FILE_SIZE: 'Files can be at most 25 MB',
  LIMIT_FILE_COUNT: 'Attach one file per message',
  LIMIT_UNEXPECTED_FILE: 'Attach one file per message, in the "file" field',
};

//turns known library errors into a clear status and message, returns null for anything else
function knownError(err) {
  //express.json() could not read the request body because it is not valid json
  if (err.type === 'entity.parse.failed') {
    return { status: 400, message: 'Invalid JSON body' };
  }
  //multer could not accept the upload, the user sent too much or the wrong way
  if (err.name === 'MulterError') {
    return { status: 400, message: UPLOAD_ERRORS[err.code] || 'The upload could not be read' };
  }
  //prisma errors carry a code like P2002
  if (typeof err.code === 'string' && PRISMA_CLIENT_ERRORS[err.code]) {
    return PRISMA_CLIENT_ERRORS[err.code];
  }
  return null;
}

//central error handler, express sends any error passed to next(err) here
//it must have 4 parameters (err, req, res, next) or express won't treat it as an error handler
function errorHandler(err, req, res, next) {
  //if a response was already started, express must handle it (it closes the connection)
  if (res.headersSent) {
    return next(err);
  }

  //known library errors get a fixed status and a safe message instead of their raw text
  const known = knownError(err);
  if (known) {
    return res.status(known.status).json({ error: known.message });
  }

  //some libraries use statusCode instead of status, so check both
  let status = err.status || err.statusCode || 500;

  //only accept real error codes (400 to 599), anything else is treated as a server error
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    status = 500;
  }

  //server errors (500 and above) may contain internal details like db info
  if (status >= 500) {
    //log the full error on the server so the team can debug it
    console.error(err);
    //send a generic message so internal details are never shown to the user
    return res.status(status).json({ error: 'Internal server error' });
  }

  //client errors (400s) are safe to show, use a fallback if the message is empty
  res.status(status).json({ error: err.message || 'Request failed' });
}

//export so app.js can register it as the last middleware
module.exports = errorHandler;
