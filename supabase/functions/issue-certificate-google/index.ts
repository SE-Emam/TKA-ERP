// Supabase Edge Function: issue-certificate-google
// Proxies to the Apps Script exec URL (AutoCrat trigger) via POST.
// Config comes from Supabase secrets.

const SCRIPT_URL = Deno.env.get('CERT_ISSUE_SCRIPT_URL') ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method not allowed' }), { status: 405 });
  }
  if (!SCRIPT_URL) {
    return new Response(JSON.stringify({ error: 'CERT_ISSUE_SCRIPT_URL not set' }), { status: 503 });
  }

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch {
    return new Response(JSON.stringify({ error: 'invalid json' }), { status: 400 });
  }

  try {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) {
      params.set(k, String(v));
    }
    const res = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const text = await res.text();
    return new Response(JSON.stringify({ ok: res.ok, status: res.status, body: text }), {
      status: res.ok ? 200 : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});