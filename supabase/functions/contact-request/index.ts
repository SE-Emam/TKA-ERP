// Supabase Edge Function: contact-request
//
// The rate-limited write path for the guardian contact intake (gate readiness).
// It is NOT the switch that opens the intake: the database gate stays closed
// until an administrator opens it, and the insert policy refuses every write
// while it is closed.
//
// Two credentials are used on purpose:
//   * the anonymous key for the gate read and the insert, so the database's own
//     policy is the final authority and the function cannot bypass the gate;
//   * the service key only for the per-source counter, which no client role may
//     call.
//
// Configuration (names only; no values in the repository):
//   CONTACT_REQUEST_NOTIFY_URL   optional webhook for "a request arrived"
//   CONTACT_REQUEST_MAX_PER_SOURCE  optional, default 10 per hour

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { hashSource, parseClientSource } from '../_shared/nationalId.ts';
import { createContactRequestHandler } from './handler.ts';
import { buildNotification, sendNotification } from './notify.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const NOTIFY_URL = Deno.env.get('CONTACT_REQUEST_NOTIFY_URL') ?? '';
const MAX_PER_SOURCE = Number(Deno.env.get('CONTACT_REQUEST_MAX_PER_SOURCE') ?? '10');

const CONFIGURED = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const anon = CONFIGURED ? createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } }) : null;
const admin = CONFIGURED ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const handle = createContactRequestHandler({
  configured: CONFIGURED,
  maxPerSource: Number.isFinite(MAX_PER_SOURCE) && MAX_PER_SOURCE > 0 ? MAX_PER_SOURCE : 10,

  readGate: async () => {
    const { data, error } = await anon!.rpc('contact_requests_accepting');
    if (error) throw new Error('gate unavailable');
    return data === true;
  },

  recordSource: async (sourceHash) => {
    const { data, error } = await admin!.rpc('contact_request_source_hit', {
      p_source_hash: toHex(sourceHash),
    });
    if (error) throw new Error('counter unavailable');
    return Number(data ?? 0);
  },

  insert: async (row) => {
    // The anonymous key, so the row-level policy decides. `return=minimal`
    // equivalent: no select back, and no representation the visitor could read.
    const { error } = await anon!.from('contact_requests').insert(row);
    if (error) throw new Error('insert refused');
    // The id and time are not needed for the notification to be useful, and
    // asking for them would require SELECT, which the policy does not grant.
    return { id: null, created_at: null };
  },

  notify: async (row, saved) =>
    sendNotification(NOTIFY_URL || null, buildNotification({ ...saved, course_id: row.course_id, locale: row.locale })),

  log: (stage) => {
    // Fixed categories only: no name, no phone, no address, no error text.
    console.error(`contact-request: ${stage}`);
  },

  sourceOf: (req) => parseClientSource(req.headers),
  hashSourceOf: hashSource,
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
