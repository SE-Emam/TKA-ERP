// Supabase Edge Function: issue-certificate-google
// Server-side proxy to the Apps Script issuer (AutoCrat trigger).
//
// SECURITY (architecture review 2026-11-06, finding V2): the original version
// forwarded ANY JSON field from ANY caller straight to the Apps Script URL.
// It now requires a signed-in user, checks the certificate-issue permission
// server-side with that user's own token, forwards an allow-list of fields and
// never returns the upstream payload.
//
// CONTRACT (finding G5, 2026-12-15): the issue form, Sheet1 of the
// "certificate 2026" spreadsheet and the Apps Script share one column order,
// Name | ID | Date | Program | Level | MK. This function now accepts and
// forwards exactly that contract. It used to expect a different field set
// (student_name/course_title/...), which the form never sent, so every request
// was refused before it reached the script.
//
// This file only wires the environment to the handler in ./handler.ts. The
// request path lives there and the field rules in ./payload.ts, so both can be
// unit-tested without Deno, a script endpoint or any network.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { createIssueCertificateHandler, type Caller } from './handler.ts';

const SCRIPT_URL = Deno.env.get('CERT_ISSUE_SCRIPT_URL') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CONFIGURED = Boolean(SCRIPT_URL && SUPABASE_URL && ANON_KEY);

/** The handler only needs the id; the token rides along for the grant check. */
type AuthedCaller = Caller & { token: string };

function callerClient(token: string) {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
}

const handle = createIssueCertificateHandler({
  configured: CONFIGURED,

  authenticate: async (req) => {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;
    const { data, error } = await callerClient(token).auth.getUser();
    if (error || !data?.user) return null;
    return { id: data.user.id, token } satisfies AuthedCaller;
  },

  authorise: async (caller) => {
    const token = (caller as AuthedCaller).token;
    if (!token) return false;
    // has_grant() answers true for an administrator and for an active
    // certificates.issue grant scoped to all. RLS and the helper run as the
    // caller, so a client cannot spoof the answer.
    const { data, error } = await callerClient(token).rpc('has_grant', {
      p_user_id: caller.id,
      p_grant_key: 'certificates.issue',
      p_scope_type: 'all',
      p_scope_id: null,
    });
    if (error) return false;
    return data === true;
  },

  forward: async (params) => {
    const upstream = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    return { ok: upstream.ok };
  },

  log: (stage) => {
    // Fixed categories only: no field values, no national ID, no error text.
    console.error(`issue-certificate-google: ${stage}`);
  },
});

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return new Response(JSON.stringify({ error: 'request failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
