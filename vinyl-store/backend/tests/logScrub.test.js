//Tests that a failed email never writes a customer address into the server logs (SCRUM-281).
const { scrubEmails } = require('../src/utils/scrubLog');

describe('scrubEmails', () => {
  it('replaces a plain email address with [email]', () => {
    expect(scrubEmails('Mailbox not found: user@example.com')).toBe(
      'Mailbox not found: [email]'
    );
  });

  it('replaces every email in a message', () => {
    expect(scrubEmails('550 <a@b.com> rejected, cc c@d.org')).toBe(
      '550 <[email]> rejected, cc [email]'
    );
  });

  it('covers smtp style errors with a name and address', () => {
    expect(scrubEmails('Recipient "Ada Lovelace" <ada@vinyl.test> rejected')).toBe(
      'Recipient "Ada Lovelace" <[email]> rejected'
    );
  });

  it('leaves text without emails unchanged', () => {
    expect(scrubEmails('SMTP did not accept the recipient')).toBe(
      'SMTP did not accept the recipient'
    );
  });

  it('handles undefined and null safely', () => {
    expect(scrubEmails(undefined)).toBe('');
    expect(scrubEmails(null)).toBe('');
  });
});