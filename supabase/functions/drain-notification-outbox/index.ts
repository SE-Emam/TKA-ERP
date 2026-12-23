// Supabase Edge Function: drain-notification-outbox
// Sends the queued rows in public.notification_outbox (decision 4).
//
// Access: a scheduler or the office calls it with `x-drain-key`, compared to the
// DRAIN_KEY function secret. Without that secret set, the function refuses
// every call: an open drain would let anyone flush the queue.
//
// Mail: the same implicit-TLS SMTP path as send-email, on the same settings
// (_shared/smtpConfig.ts: SMTP_HOST, SMTP_USER, SMTP_PASS and
// MESSAGING_FROM_ADDRESS). If any of the four is absent the handler claims
// nothing and answers `mail_not_configured` - a row is not burned on a send
// that cannot happen.
//
// The rules live in ./handler.ts so they are tested without Deno or a mailbox.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { mailFromCommand, readSmtpSettings } from '../_shared/smtpConfig.ts';
import { drainOutbox, type OutboxRow } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const DRAIN_KEY = Deno.env.get('DRAIN_KEY') ?? '';
// Null when any of the four mail settings is missing: the drain then refuses
// before it claims a row.
const smtp = readSmtpSettings((name) => Deno.env.get(name));

const CONFIGURED = Boolean(smtp && SUPABASE_URL && SERVICE_ROLE_KEY);

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

function b64(s: string): string {
  return btoa(s);
}

/** Runs one SMTP conversation. Throws on any rejection; the server's replies
 *  are never returned to the caller and never stored on a row. */
async function smtpSend(to: string, subject: string, text: string): Promise<void> {
  const settings = smtp;
  if (!settings) throw new Error('mail not configured');

  const sock = await Deno.connectTls({ hostname: settings.host, port: 465 });
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const buf = new Uint8Array(4096);

  async function read(): Promise<string> {
    const n = await sock.read(buf);
    if (n === null) return '';
    return dec.decode(buf.subarray(0, n));
  }
  async function write(s: string) {
    await sock.write(enc.encode(s));
  }

  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const data = [
    `From: ${clean(settings.from)}`,
    `To: ${clean(to)}`,
    `Subject: ${clean(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..'),
  ].join('\r\n');

  try {
    let resp = await read();
    if (!resp.startsWith('220')) throw new Error('greeting rejected');
    await write('EHLO tka\r\n');
    resp = await read();
    await write('AUTH LOGIN\r\n');
    resp = await read();
    if (!resp.startsWith('334')) throw new Error('auth not offered');
    await write(b64(settings.user) + '\r\n');
    resp = await read();
    if (!resp.startsWith('334')) throw new Error('user rejected');
    await write(b64(settings.pass) + '\r\n');
    resp = await read();
    if (!resp.startsWith('235')) throw new Error('auth rejected');
    // The envelope sender is the sender address, not the username that just
    // authenticated. See _shared/smtpConfig.ts.
    await write(mailFromCommand(settings) + '\r\n');
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('sender rejected');
    await write(`RCPT TO:<${clean(to)}>\r\n`);
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('recipient rejected');
    await write('DATA\r\n');
    resp = await read();
    if (!resp.startsWith('354')) throw new Error('data rejected');
    await write(data + '\r\n.\r\n');
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('message rejected');
    await write('QUIT\r\n');
  } finally {
    try {
      sock.close();
    } catch {
      // already closed
    }
  }
}

/** The address for a row: the account's email, then the office fallback from
 *  configuration. Never from the payload, which the queue writer controls. */
async function resolveAddress(row: OutboxRow): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(row.recipient_id);
  const email = data?.user?.email ?? null;
  if (email) return email;

  const { data: config } = await admin
    .from('notification_config')
    .select('office_email')
    .eq('id', true)
    .maybeSingle();
  const office = (config as { office_email?: string | null } | null)?.office_email ?? null;
  return office;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405 });
  }
  if (!DRAIN_KEY || req.headers.get('x-drain-key') !== DRAIN_KEY) {
    return new Response(JSON.stringify({ error: 'not_authorized' }), { status: 401 });
  }

  let limit = 20;
  try {
    const body = await req.json();
    if (typeof body?.limit === 'number') limit = Math.min(Math.max(body.limit, 1), 100);
  } catch {
    // no body: the default batch
  }

  const result = await drainOutbox(
    {
      configured: CONFIGURED,
      claim: async (n) => {
        const { data, error } = await admin.rpc('notification_outbox_claim', { p_limit: n });
        if (error) throw error;
        return (data ?? []) as OutboxRow[];
      },
      resolveAddress,
      send: smtpSend,
      mark: async (id, ok, errorCode) => {
        const { error } = await admin.rpc('notification_outbox_mark', {
          p_id: id,
          p_ok: ok,
          p_error_code: errorCode ?? null,
        });
        if (error) throw error;
      },
    },
    limit,
  );

  return new Response(JSON.stringify(result), {
    status: result.reason === 'mail_not_configured' ? 503 : 200,
    headers: { 'content-type': 'application/json' },
  });
});
