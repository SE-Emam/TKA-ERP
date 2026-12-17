// Supabase Edge Function: certificate-lookup
//
// The trusted read path for national-ID certificate search (finding A11,
// option A). The browser posts the national ID here; this function computes the
// keyed HMAC with a key that exists only in the function environment and asks a
// database function that accepts nothing but that HMAC. No client role can call
// the database function directly.
//
// Certificate-number search also comes through here. It needs no key, but it
// needs the per-source limit that only this function can apply: PostgREST
// cannot pass a client address to a database function, and serials are short
// and enumerable. public.public_certificate_lookup is no longer granted to any
// client role.
//
// The key names, never values, are documented in .env.example:
//   NATIONAL_ID_LOOKUP_KEY  base64 or hex, 32 bytes
// The database client uses the service role because the HMAC-accepting function
// is granted to service_role only; the caller is anonymous by design and is
// controlled by the per-source limit below.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { corsHeaders } from '../_shared/cors.ts';
import { computeLookupHmac, decodeKey } from '../_shared/nationalId.ts';
import { createCertificateLookupHandler } from './handler.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const LOOKUP_KEY_SECRET = Deno.env.get('NATIONAL_ID_LOOKUP_KEY') ?? '';
const MAX_PER_SOURCE = Number(Deno.env.get('CERT_LOOKUP_MAX_PER_SOURCE') ?? '20');

let lookupKey: Uint8Array | null = null;
try {
  lookupKey = decodeKey(LOOKUP_KEY_SECRET);
} catch {
  lookupKey = null;
}

const CONFIGURED = Boolean(SUPABASE_URL && SERVICE_KEY && lookupKey);
const admin = CONFIGURED ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

const handle = createCertificateLookupHandler({
  configured: CONFIGURED,
  maxPerSource: Number.isFinite(MAX_PER_SOURCE) && MAX_PER_SOURCE > 0 ? MAX_PER_SOURCE : 20,

  recordSource: async (sourceHash) => {
    const { data, error } = await admin!.rpc('certificate_lookup_source_hit', {
      p_source_hash: toHex(sourceHash),
    });
    if (error) throw new Error('counter unavailable');
    return Number(data ?? 0);
  },

  computeHmac: async (digits) => computeLookupHmac(lookupKey as Uint8Array, digits),

  lookupBySerial: async (serial) => {
    // Serial search shares the per-source counter above. It goes through this
    // function rather than the public RPC because serials are enumerable and
    // only the function can see a caller address.
    const { data, error } = await admin!.rpc('certificate_lookup_by_serial', {
      p_serial: serial,
    });
    if (error) throw new Error('lookup unavailable');
    return data;
  },

  lookup: async (hmac) => {
    const { data, error } = await admin!.rpc('certificate_lookup_by_national_id', {
      p_hmac: toHex(hmac),
    });
    if (error) throw new Error('lookup unavailable');
    return data;
  },

  log: (stage) => {
    // Fixed categories only: no value, no address, no error text.
    console.error(`certificate-lookup: ${stage}`);
  },
});

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    // The last-resort refusal carries the CORS headers too: a page that cannot
    // read this would report a network failure instead of a plain refusal.
    return new Response(JSON.stringify({ error: 'request failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(req) },
    });
  }
});
