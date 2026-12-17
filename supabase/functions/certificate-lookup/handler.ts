// HTTP handler for the public certificate lookup by national ID, with its
// collaborators injected (finding A11, option A: the edge function is the
// trusted path).
//
// The browser posts the national ID here; this function computes the keyed
// HMAC and asks the database for rows that match that HMAC. The plaintext never
// reaches the database, is never logged and is never echoed back. The database
// function it calls takes only the HMAC and is granted to no client role, so
// this function is the only way in.
//
// Every refusal is a fixed, generic string. A throttled caller, an invalid
// value and an unknown value all learn nothing about existence.

import { corsHeaders, preflightResponse } from '../_shared/cors.ts';
import { hashSource, normalizeNationalId, parseClientSource } from '../_shared/nationalId.ts';

export type Stage =
  | 'payload:rejected'
  | 'throttle:refused'
  | 'lookup:failed'
  | 'lookup:answered';

/** A certificate serial: 400213 or 400213BT. Same shape the database accepts. */
const SERIAL_PATTERN = /^[0-9]{4,10}[A-Z]{0,6}$/;

export function normalizeSerial(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const serial = value.replace(/\s/g, '').toUpperCase();
  return SERIAL_PATTERN.test(serial) ? serial : null;
}

export interface LookupDeps {
  /** True only when the keys and the project credentials are present. */
  configured: boolean;
  /** Per-source allowance inside the function's window. */
  maxPerSource: number;
  /** Count one attempt for this source and return the new count. */
  recordSource: (sourceHash: Uint8Array) => Promise<number>;
  /** The keyed lookup index for fourteen digits. */
  computeHmac: (digits: string) => Promise<Uint8Array>;
  /** Ask the database for the PUB-04 rows of this HMAC. */
  lookup: (hmac: Uint8Array) => Promise<unknown>;
  /** Ask the database for the PUB-04 rows of this serial or serial+MK. */
  lookupBySerial: (serial: string) => Promise<unknown>;
  /** Fixed stage categories only: never the value, never an address. */
  log: (stage: Stage) => void;
  /** Optional source resolver so tests do not need real headers. */
  sourceOf?: (req: Request) => string | null;
}

// The public response carries four fields. document_url is deliberately absent:
// the certificate file itself is not public (owner decision 2026-12-17), and
// keeping it out of this whitelist means a database change cannot widen the
// response by accident.
const PUB04_FIELDS = ['certificate_number', 'student_name', 'course_name', 'issued_at'] as const;

function json(body: unknown, status: number, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}

/** Keep only the four PUB-04 fields, so a database change cannot widen the
 *  public response by accident. */
export function toPublicRows(data: unknown): Array<Record<string, unknown>> {
  const list = Array.isArray(data) ? data : data ? [data] : [];
  return list
    .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
    .map((row) => {
      const out: Record<string, unknown> = {};
      for (const field of PUB04_FIELDS) out[field] = row[field] ?? null;
      return out;
    })
    .filter((row) => typeof row.certificate_number === 'string' && row.certificate_number !== '');
}

export function createCertificateLookupHandler(deps: LookupDeps) {
  const sourceOf = deps.sourceOf ?? ((req: Request) => parseClientSource(req.headers));

  return async function handle(req: Request): Promise<Response> {
    // The browser's preflight, before anything else: no body, no counter, no
    // lookup. Without this the browser refuses to send the real request.
    if (req.method === 'OPTIONS') return preflightResponse(req);

    // Every response below carries the same CORS headers as the preflight, so a
    // refusal is readable by the page instead of arriving as a network error.
    const cors = corsHeaders(req);
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405, cors);
    if (!deps.configured) return json({ error: 'lookup is not configured' }, 503, cors);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      deps.log('payload:rejected');
      return json({ error: 'invalid request' }, 400, cors);
    }

    const record = body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

    // Two search modes, one endpoint, one per-source counter. A national ID
    // needs the key this function holds; a serial does not, but it needs the
    // per-source limit that only exists here, because PostgREST cannot pass a
    // client address to a database function and serials are enumerable.
    let serial: string | null = null;
    let digits: string | null = null;
    if (record.certificate_number !== undefined) {
      serial = normalizeSerial(record.certificate_number);
      if (serial === null) {
        deps.log('payload:rejected');
        return json({ error: 'invalid request' }, 400, cors);
      }
    } else {
      digits = normalizeNationalId(record.national_id);
      if (!digits) {
        deps.log('payload:rejected');
        return json({ error: 'invalid request' }, 400, cors);
      }
    }

    // Per-source limit first: a caller who is over the limit is refused before
    // any lookup happens, and the refusal says nothing about the value.
    const source = sourceOf(req);
    if (!source) {
      deps.log('throttle:refused');
      return json({ error: 'too many requests' }, 429, cors);
    }
    try {
      const attempts = await deps.recordSource(await hashSource(source));
      if (attempts > deps.maxPerSource) {
        deps.log('throttle:refused');
        return json({ error: 'too many requests' }, 429, cors);
      }
    } catch {
      // A counter that cannot be written must not open the door.
      deps.log('throttle:refused');
      return json({ error: 'too many requests' }, 429, cors);
    }

    let data: unknown;
    if (serial !== null) {
      try {
        data = await deps.lookupBySerial(serial);
      } catch {
        deps.log('lookup:failed');
        return json({ error: 'lookup failed' }, 502, cors);
      }
    } else {
      let hmac: Uint8Array;
      try {
        hmac = await deps.computeHmac(digits);
      } catch {
        deps.log('lookup:failed');
        return json({ error: 'lookup failed' }, 500, cors);
      }

      try {
        data = await deps.lookup(hmac);
      } catch {
        deps.log('lookup:failed');
        return json({ error: 'lookup failed' }, 502, cors);
      }
    }

    deps.log('lookup:answered');
    return json({ rows: toPublicRows(data) }, 200, cors);
  };
}
