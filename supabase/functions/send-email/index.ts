// Supabase Edge Function: send-email
// Sends email via Gmail SMTP (TLS 465) using manual SMTP protocol (no external deps).

const GMAIL_USER = Deno.env.get('GMAIL_USER') ?? '';
const GMAIL_PASS = Deno.env.get('GMAIL_APP_PASSWORD') ?? '';
const FROM = Deno.env.get('MESSAGING_FROM_ADDRESS') ?? GMAIL_USER;

function b64(s: string): string {
  return btoa(s);
}

async function smtpSend(to: string, subject: string, text: string): Promise<string> {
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
  let resp = await read();
  if (!resp.startsWith('220')) throw new Error('greeting: ' + resp);
  await write('EHLO tka\r\n');
  resp = await read();
  await write('AUTH LOGIN\r\n');
  resp = await read();
  if (!resp.startsWith('334')) throw new Error('auth: ' + resp);
  await write(b64(GMAIL_USER) + '\r\n');
  resp = await read();
  if (!resp.startsWith('334')) throw new Error('user: ' + resp);
  await write(b64(GMAIL_PASS) + '\r\n');
  resp = await read();
  if (!resp.startsWith('235')) throw new Error('pass: ' + resp);
  await write(`MAIL FROM:<${FROM}>\r\n`);
  resp = await read();
  if (!resp.startsWith('250')) throw new Error('mailfrom: ' + resp);
  await write(`RCPT TO:<${to}>\r\n`);
  resp = await read();
  if (!resp.startsWith('250')) throw new Error('rcpt: ' + resp);
  await write('DATA\r\n');
  resp = await read();
  if (!resp.startsWith('354')) throw new Error('data: ' + resp);
  const msg = `From: ${FROM}\r\nTo: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n.\r\n`;
  await write(msg);
  resp = await read();
  if (!resp.startsWith('250')) throw new Error('send: ' + resp);
  await write('QUIT\r\n');
  try { await conn.close(); } catch { /* ignore */ }
  return resp;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method not allowed' }), { status: 405 });
  }
  if (!GMAIL_USER || !GMAIL_PASS) {
    return new Response(JSON.stringify({ error: 'Gmail not configured (missing secrets)' }), { status: 503 });
  }
  let body: { to?: string; subject?: string; text?: string } = {};
  try { body = await req.json(); } catch {
    return new Response(JSON.stringify({ error: 'invalid json' }), { status: 400 });
  }
  const { to, subject, text } = body;
  if (!to || !subject || !text) {
    return new Response(JSON.stringify({ error: 'missing to/subject/text' }), { status: 400 });
  }
  try {
    const r = await smtpSend(to, subject, text);
    return new Response(JSON.stringify({ ok: true, resp: r.trim() }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
