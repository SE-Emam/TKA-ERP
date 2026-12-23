// The SMTP settings the two mail-sending functions read from the environment:
// send-email and drain-notification-outbox.
//
// One module decides this for both, because they speak to the same mailbox and
// a drift between them is a send that fails with nothing in the logs to say
// why. The provider on hosted is Resend: SMTP_HOST is its SMTP host, SMTP_USER
// is the literal username the provider issues, SMTP_PASS is the API key.
//
// The separation that matters, and the reason this file exists:
//
//   SMTP_USER / SMTP_PASS   authenticate the connection.
//   MESSAGING_FROM_ADDRESS  is the sender: MAIL FROM and the From header.
//
// They are not interchangeable, and the sender is never derived from the
// username. The old Gmail path could use the mailbox address as both, because
// Gmail's username *was* an address. Resend's username is `resend`, so a
// MAIL FROM built from the username is not an address at all and the server
// rejects it. mailFromCommand() below is the only place the envelope sender is
// built, and tests/unit/smtpConfig.test.ts holds that line so the old coupling
// cannot come back unnoticed.
//
// Fail closed: no default host, no default port, no default sender, no fallback
// provider. If any of the four settings is missing, readSmtpSettings() returns
// null and the caller refuses to send with the `mail_not_configured` behaviour
// both functions already had for the Gmail pair.

export interface SmtpSettings {
  /** SMTP_HOST: the server both functions connect to. */
  host: string;
  /** SMTP_USER: authentication only. Never assumed to be an address. */
  user: string;
  /** SMTP_PASS: authentication only. */
  pass: string;
  /** MESSAGING_FROM_ADDRESS: the sender, for MAIL FROM and the From header. */
  from: string;
}

/** How the caller reads the environment: Deno.env.get in a function, a fixed
 *  map in a test. Absent and empty are the same thing here. */
export type EnvLookup = (name: string) => string | undefined;

/** The four settings, in the order an operator has to think about them. */
export const SMTP_ENV_NAMES = [
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASS',
  'MESSAGING_FROM_ADDRESS',
] as const;

/**
 * Read the four settings, or null when any one of them is missing.
 *
 * Surrounding whitespace is stripped so a secret pasted with a trailing
 * newline still authenticates; a value that is only whitespace counts as
 * missing, which keeps the fail-closed rule honest.
 */
export function readSmtpSettings(env: EnvLookup): SmtpSettings | null {
  const value = (name: string) => (env(name) ?? '').trim();
  const host = value('SMTP_HOST');
  const user = value('SMTP_USER');
  const pass = value('SMTP_PASS');
  const from = value('MESSAGING_FROM_ADDRESS');

  if (!host || !user || !pass || !from) return null;

  return { host, user, pass, from };
}

/**
 * The envelope sender line for the SMTP conversation.
 *
 * Built from the sender address, never from the username: a MAIL FROM that
 * carries `resend` instead of the mailbox address is a message the server
 * refuses, and it would be refused only at send time, on a live notification.
 */
export function mailFromCommand(settings: SmtpSettings): string {
  return `MAIL FROM:<${settings.from}>`;
}
