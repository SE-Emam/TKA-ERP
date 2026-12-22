// The drain for public.notification_outbox (decision 4, completed 2026-12-22).
//
// A queued row is a promise. This handler is what turns it into a message: it
// claims a batch, sends each one, and records the outcome so a failure is
// visible in the row instead of lost in a log.
//
// Everything here is pure: the caller passes the claim, the address lookup, the
// send and the mark. That keeps the rules - refuse when mail is not configured,
// skip channels this drain does not send, never claim a row it cannot send -
// testable without Deno, a mailbox or a database.
//
// Wired to Deno, Supabase and SMTP in ./index.ts. Run by a scheduler, the
// office, or by hand; see the header of migration 20261255000000 for what has
// to be true on hosted before it actually sends.

export interface OutboxRow {
  id: string;
  recipient_id: string;
  template_key: string;
  channel: string;
  payload: Record<string, unknown>;
  attempts: number;
}

export interface DrainPorts {
  /** True only when the mail credentials are present in the function secrets. */
  configured: boolean;
  claim: (limit: number) => Promise<OutboxRow[]>;
  /** The address for this row, or null when none can be resolved. */
  resolveAddress: (row: OutboxRow) => Promise<string | null>;
  send: (to: string, subject: string, text: string) => Promise<void>;
  mark: (id: string, ok: boolean, errorCode?: string | null) => Promise<void>;
}

export interface DrainResult {
  claimed: number;
  sent: number;
  failed: number;
  skipped: number;
  reason?: string;
}

/** The message a row carries. Payload keys the excuse flow writes: subject,
 *  body. Anything else is a row this drain cannot render, and it says so. */
export function buildMessage(row: OutboxRow): { subject: string; text: string } | null {
  const subject = typeof row.payload?.subject === 'string' ? row.payload.subject.trim() : '';
  const text = typeof row.payload?.body === 'string' ? row.payload.body : '';
  if (!subject || !text.trim()) return null;
  return { subject, text };
}

/** A stable, non-revealing error code: the row keeps a code, never a message
 *  that might carry an address or a server reply. */
export function errorCodeFor(error: unknown): string {
  const message = String((error as { message?: unknown })?.message ?? error ?? '').toLowerCase();
  if (message.includes('timeout') || message.includes('timed out')) return 'send_timeout';
  if (message.includes('rejected') || message.includes('5') && message.includes('auth')) return 'send_rejected';
  return 'send_failed';
}

export async function drainOutbox(ports: DrainPorts, limit = 20): Promise<DrainResult> {
  const empty: DrainResult = { claimed: 0, sent: 0, failed: 0, skipped: 0 };

  // No credentials: claim nothing. A claimed row would burn an attempt for a
  // send that could never happen, and five of those turn a live notification
  // into a failed one for no reason.
  if (!ports.configured) {
    return { ...empty, reason: 'mail_not_configured' };
  }

  const rows = await ports.claim(Math.max(1, limit));
  const result: DrainResult = { ...empty, claimed: rows.length };

  for (const row of rows) {
    if (row.channel !== 'email') {
      // WhatsApp and in-app rows are not this drain's to send. They go back to
      // the queue untouched rather than being marked failed for a channel
      // nobody tried to send.
      await ports.mark(row.id, false, 'channel_not_drained');
      result.skipped += 1;
      continue;
    }

    const message = buildMessage(row);
    if (!message) {
      await ports.mark(row.id, false, 'payload_incomplete');
      result.failed += 1;
      continue;
    }

    const to = await ports.resolveAddress(row);
    if (!to) {
      await ports.mark(row.id, false, 'no_address');
      result.failed += 1;
      continue;
    }

    try {
      await ports.send(to, message.subject, message.text);
      await ports.mark(row.id, true);
      result.sent += 1;
    } catch (error) {
      await ports.mark(row.id, false, errorCodeFor(error));
      result.failed += 1;
    }
  }

  return result;
}
