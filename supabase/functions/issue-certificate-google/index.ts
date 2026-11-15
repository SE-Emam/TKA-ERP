// Supabase Edge Function: issue-certificate-google
// Server-side proxy to the Apps Script issuer (AutoCrat trigger).
//
// SECURITY (architecture review 2026-11-06, finding V2): the previous version
// forwarded ANY JSON field from ANY caller straight to the Apps Script URL.
// It now requires a signed-in user, checks the certificate-issue permission
// server-side, forwards an allow-list of fields only, and never returns the
// upstream payload verbatim.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SCRIPT_URL = Deno.env.get('CERT_ISSUE_SCRIPT_URL') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const ALLOWED_FIELDS = [
  'student_name',
  'course_title',
  'level',
  'issue_date',
  'grade',
  'certificate_number',
] as const;

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  if (!SCRIPT_URL || !SUPABASE_URL || !ANON_KEY) {
    return json({ error: 'issuer is not configured' }, 503);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'missing bearer token' }, 401);

  // Identify the caller with their own token; RLS and helper functions run as
  // that user, so the permission check below cannot be spoofed by the client.
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData?.user) return json({ error: 'invalid session' }, 401);

  const { data: allowed, error: permError } = await client.rpc('has_grant', {
    p_user_id: userData.user.id,
    p_grant_key: 'certificates.issue',
    p_scope_type: 'all',
    p_scope_id: null,
  });
  if (permError) return json({ error: 'permission check failed' }, 403);
  if (allowed !== true) return json({ error: 'not authorized to issue certificates' }, 403);

  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'invalid payload' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  const params = new URLSearchParams();
  for (const field of ALLOWED_FIELDS) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' && typeof value !== 'number') {
      return json({ error: `invalid field: ${field}` }, 400);
    }
    const text = String(value);
    if (text.length > 200) return json({ error: `field too long: ${field}` }, 400);
    params.set(field, text);
  }

  if (!params.has('student_name') || !params.has('course_title')) {
    return json({ error: 'student_name and course_title are required' }, 400);
  }

  try {
    const upstream = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    // Never echo the upstream body to the caller; report only success.
    if (!upstream.ok) {
      console.error('certificate issuer responded', upstream.status);
      return json({ ok: false, status: upstream.status }, 502);
    }
    return json({ ok: true }, 200);
  } catch (error) {
    console.error('certificate issuer request failed', String(error));
    return json({ ok: false }, 500);
  }
});
