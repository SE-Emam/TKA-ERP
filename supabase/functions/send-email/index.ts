// Supabase Edge Function: send-email
// Sends one plain-text message through the configured mailbox over implicit
// TLS (port 465).
//
// Access control (security review 2026-12-14, finding A3): the function used to
// accept any caller and to build the SMTP envelope and headers straight from
// the request body. It now requires a signed-in caller who holds the
// administrator role, validates the recipient and the headers, and hands the
// SMTP session a pre-built DATA payload.
//
// This file only wires the environment to the handler in ./handler.ts. The
// request path and the rules live in handler.ts and message.ts so they can be
// unit-tested without Deno, a mail server or any network.
//
// The administrator test is public.is_admin(), which is why this function's
// revocation behaviour depends on migration 20261218000000 (finding A1): that
// migration is what makes a revoked administrator stop answering true.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { createSendEmailHandler, type Stage } from './handler.ts';
import type { Caller } from './message.ts';

const GMAIL_USER = Deno.env.get('GMAIL_USER') ?? '';
const GMAIL_PASS = Deno.env.get('GMAIL_APP_PASSWORD') ?? '';
const FROM = Deno.env.get('MESSAGING_FROM_ADDRESS') ?? GMAIL_USER;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const CONFIGURED = Boolean(GMAIL_USER && GMAIL_PASS && SUPABASE_URL && ANON_KEY);

function b64(s: string): string {
  return btoa(s);
}

/** Runs the SMTP conversation. Throws on any rejection; the server's replies
 *  are never returned to the caller. */
async function smtpSend(to: string, data: string): Promise<void> {
  const conn = await Deno.connectTls({ hostname: 'smtp.gmail.com', port: 465 });
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const buf = new Uint8Array(4096);

  async function read(): Promise<string> {
    const n = await conn.read(buf);
    if (n === null) return '';
    return dec.decode(buf.subarray(0, n));
  }
  async function write(s: string) {
    await conn.write(enc.encode(s));
  }

  try {
    let resp = await read();
    if (!resp.startsWith('220')) throw new Error('greeting rejected');
    await write('EHLO tka\r\n');
    resp = await read();
    await write('AUTH LOGIN\r\n');
    resp = await read();
    if (!resp.startsWith('334')) throw new Error('auth not offered');
    await write(b64(GMAIL_USER) + '\r\n');
    resp = await read();
    if (!resp.startsWith('334')) throw new Error('auth user rejected');
    await write(b64(GMAIL_PASS) + '\r\n');
    resp = await read();
    if (!resp.startsWith('235')) throw new Error('auth failed');
    await write(`MAIL FROM:<${FROM}>\r\n`);
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('sender rejected');
    await write(`RCPT TO:<${to}>\r\n`);
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('recipient rejected');
    await write('DATA\r\n');
    resp = await read();
    if (!resp.startsWith('354')) throw new Error('data not accepted');
    await write(data);
    resp = await read();
    if (!resp.startsWith('250')) throw new Error('message rejected');
    await write('QUIT\r\n');
  } finally {
    try {
      await conn.close();
    } catch {
      // closing a failed connection is not an error worth reporting
    }
  }
}

/** Identify the caller with their own token and ask the database for the
 *  administrator answer. Any doubt resolves to "not an administrator". */
async function authenticate(req: Request): Promise<Caller | null> {
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return null;

  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData?.user) return null;

  const { data: isAdmin, error: roleError } = await client.rpc('is_admin');
  if (roleError) return { id: userData.user.id, isAdmin: false };

  return { id: userData.user.id, isAdmin: isAdmin === true };
}

Deno.serve(
  createSendEmailHandler({
    configured: CONFIGURED,
    from: FROM,
    authenticate,
    deliver: smtpSend,
    log: (stage: Stage) => console.error(`send-email stage=${stage}`),
  }),
);
