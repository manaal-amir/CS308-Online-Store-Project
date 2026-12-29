//removes email addresses from a log message, so a failed email never writes a
//customer's address into the server logs (SCRUM-281)
//smtp errors look like "Mailbox not found: user@example.com" or "550 <x@y.com>: Recipient rejected"
//this covers any email-looking token, whether it came from nodemailer or the mail server
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function scrubEmails(text) {
  return String(text ?? '').replace(EMAIL_PATTERN, '[email]');
}

module.exports = { scrubEmails };
