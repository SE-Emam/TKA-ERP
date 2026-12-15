// Pure helpers for the send-email function: caller authorisation, recipient and
// header validation, and SMTP DATA construction.
//
// Kept free of Deno and network APIs so the rules can be exercised directly by
// the unit tests (tests/unit/sendEmailValidation.test.ts) without a running
// function, a mail server or any live network target.

export interface Caller {
  id: string | null;
  isAdmin: boolean;
}

export type Refusal = { ok: false; status: number; error: string };
export type Permitted = { ok: true };

export type PreparedMessage = { ok: true; to: string; data: string };

/** Header values are a single line by definition: no CR, LF or other control. */
const CONTROL_OR_NEWLINE = /[\u0000-\u001f\u007f]/;

/** One address only. Commas, semicolons, angle brackets and spaces are not part
 *  of this shape, so an address list cannot be smuggled through. */
const SINGLE_ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export const MAX_ADDRESS_LENGTH = 254;
export const MAX_SUBJECT_LENGTH = 200;
export const MAX_BODY_LENGTH = 10000;

/**
 * Who may send. There is no messaging permission key in the grant matrix, so
 * this is deliberately the narrowest existing authority: an administrator.
 * A signed-out or anonymous caller is refused before anything else happens.
 */
export function authoriseSender(caller: Caller | null | undefined): Permitted | Refusal {
  if (!caller || !caller.id) {
    return { ok: false, status: 401, error: 'missing or invalid session' };
  }
  if (!caller.isAdmin) {
    return { ok: false, status: 403, error: 'not authorized to send mail' };
  }
  return { ok: true };
}

/** Normalise line endings to CRLF and dot-stuff, so a body line can never be
 *  read as the SMTP end-of-data marker or as a command. */
export function toSmtpData(body: string): string {
  const normalised = body.replace(/\r\n|\r|\n/g, '\r\n');
  return normalised
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

/**
 * Validate the request body and build the SMTP DATA payload.
 * Every refusal is a fixed message: no caller input is echoed back.
 */
export function prepareMessage(body: unknown, from: string): PreparedMessage | Refusal {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid payload' };
  }

  const record = body as Record<string, unknown>;

  // Control characters are refused on the raw value, before trimming, so a
  // header can never be "cleaned into" something valid.
  const rawTo = record.to;
  if (typeof rawTo !== 'string' || CONTROL_OR_NEWLINE.test(rawTo)) {
    return { ok: false, status: 400, error: 'recipient is not a single valid address' };
  }
  const to = rawTo.trim();
  if (!to) return { ok: false, status: 400, error: 'recipient is required' };
  if (to.length > MAX_ADDRESS_LENGTH) return { ok: false, status: 400, error: 'recipient is too long' };
  if (!SINGLE_ADDRESS.test(to)) {
    return { ok: false, status: 400, error: 'recipient is not a single valid address' };
  }

  const rawSubject = record.subject;
  if (typeof rawSubject !== 'string' || CONTROL_OR_NEWLINE.test(rawSubject)) {
    return { ok: false, status: 400, error: 'subject is not a single line' };
  }
  const subject = rawSubject.trim();
  if (!subject) return { ok: false, status: 400, error: 'subject is required' };
  if (subject.length > MAX_SUBJECT_LENGTH) return { ok: false, status: 400, error: 'subject is too long' };

  const text = typeof record.text === 'string' ? record.text : null;
  if (text === null) return { ok: false, status: 400, error: 'body text is required' };
  if (text.length > MAX_BODY_LENGTH) return { ok: false, status: 400, error: 'body text is too long' };
  if (text.includes('\u0000')) return { ok: false, status: 400, error: 'body text contains a control character' };

  const data =
    `From: ${from}\r\n` +
    `To: ${to}\r\n` +
    `Subject: ${subject}\r\n` +
    'MIME-Version: 1.0\r\n' +
    'Content-Type: text/plain; charset=UTF-8\r\n' +
    'Content-Transfer-Encoding: 8bit\r\n' +
    '\r\n' +
    toSmtpData(text) +
    '\r\n.\r\n';

  return { ok: true, to, data };
}
