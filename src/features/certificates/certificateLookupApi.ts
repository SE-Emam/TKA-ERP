// Public certificate lookup API.
//
// Both search modes go through the certificate-lookup edge function. The serial
// mode needs no key, but it needs a per-source limit, and PostgREST cannot pass
// a client address to a database function: the only counter available to a
// database function is per value, which an attacker resets by varying the
// value. public.public_certificate_lookup is therefore no longer granted to any
// client role, and calling it from the browser would now fail.
//
// National-ID search goes through the certificate-lookup edge function
// (finding A11, option A). The browser posts the national ID there, the
// function computes the keyed HMAC with a key the browser never holds, and the
// database only ever sees the HMAC. The database function that accepts the HMAC
// is granted to no client role, so this path is the only way in.
//
// The legacy single-argument public_certificate_lookup(p_certificate_number) is
// deliberately NOT called from the browser. It has no rollout gate, no rate
// limit and returns the assessment score, so falling back to it would serve
// data outside PUB-04 to any visitor. When the reviewed function is absent the
// page reports the service as unavailable instead of guessing.
//
// The page must never show a raw database message to a visitor, so every
// outcome is mapped to an explicit, human-readable state.

export interface CertificateRow {
  certificate_number: string;
  issued_at: string | null;
  student_name: string;
  course_name: string;
  document_url?: string | null;
}

export type LookupMode = 'number' | 'national-id';

export type LookupOutcome =
  | { kind: 'results'; rows: CertificateRow[] }
  | { kind: 'not_found' }
  | { kind: 'throttled' }
  | { kind: 'unavailable' };

/** Mirrors the per-value window enforced inside public_certificate_lookup. */
export const THROTTLE_WINDOW_MINUTES = 10;

// Structurally compatible with supabase-js: the builder is thenable but is not
// typed as a Promise, so we accept anything awaitable.
export type RpcResult = { data: unknown; error: { message: string; code?: string } | null };
export type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
};

/** The slice of supabase-js the national-ID path needs. `context.status` is how
 *  a throttled refusal (429) is told apart from a service that is not there. */
export type FunctionsClient = {
  invoke: (
    name: string,
    options: { body: Record<string, unknown> },
  ) => PromiseLike<{ data: unknown; error: { message: string; context?: { status?: number } } | null }>;
};

export type LookupClient = RpcClient & { functions?: FunctionsClient };

/**
 * The only shape a certificate document link may take on the public page: an
 * absolute https URL. Anything else (http, javascript:, data:, a relative path,
 * an empty string) is refused, so a stored value can never become a script URL
 * or a downgrade in the page. G4's full fix is a short-lived signed reference
 * issued after a successful lookup; until that exists, this is the safe floor.
 */
export function safeDocumentUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** PUB-04: the national ID is shown masked and never in full. */
export function maskNationalId(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 5) return '';
  return `${digits.slice(0, 1)}${'*'.repeat(digits.length - 4)}${digits.slice(-3)}`;
}

export function formatIssueDate(value: string | null | undefined, locale: 'ar' | 'en'): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US');
}

export function sortNewestFirst(rows: CertificateRow[]): CertificateRow[] {
  return [...rows].sort(
    (a, b) => new Date(b.issued_at ?? 0).getTime() - new Date(a.issued_at ?? 0).getTime(),
  );
}

function normaliseRows(data: unknown): CertificateRow[] {
  const list = Array.isArray(data) ? data : data ? [data] : [];
  return (list as CertificateRow[]).filter((row) => Boolean(row && row.certificate_number));
}

/** Missing function, closed gate, or unconfigured key: the service cannot answer yet. */
/** The per-value throttle refused this attempt. Says nothing about existence. */
export function isThrottleRefusal(message: string): boolean {
  return /too many verification attempts/i.test(message);
}

export function isServiceUnavailable(message: string): boolean {
  // "not connected" is the page's own message for a build with no Supabase
  // environment. Without it the visitor is told to "try again shortly" for a
  // service that is not configured at all, which invites a retry that cannot
  // work. It belongs with the other states that mean "cannot answer yet".
  return /not enabled|not configured|not connected|could not find the function|schema cache|permission denied/i.test(
    message,
  );
}

function rowsFromPayload(data: unknown): CertificateRow[] {
  if (data && typeof data === 'object' && !Array.isArray(data) && 'rows' in data) {
    return normaliseRows((data as { rows: unknown }).rows);
  }
  return normaliseRows(data);
}

export async function lookupCertificates(
  client: LookupClient,
  mode: LookupMode,
  rawValue: string,
): Promise<LookupOutcome> {
  const value = rawValue.trim();
  if (!value) return { kind: 'not_found' };

  // National-ID search: the trusted path, never the database RPC.
  if (mode === 'national-id') {
    if (!client.functions) return { kind: 'unavailable' };
    const outcome = await client.functions.invoke('certificate-lookup', {
      body: { national_id: value },
    });
    if (outcome.error) {
      if (outcome.error.context?.status === 429 || isThrottleRefusal(outcome.error.message)) {
        return { kind: 'throttled' };
      }
      return { kind: 'unavailable' };
    }
    const rows = rowsFromPayload(outcome.data);
    return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
  }

  // Serial mode: the same endpoint as the national-ID path, so the per-source
  // limit covers enumeration. The value may be a serial (400213) or a serial
  // plus MK (400213BT); the function and the database validate the shape.
  if (!client.functions) return { kind: 'unavailable' };
  const outcome = await client.functions.invoke('certificate-lookup', {
    body: { certificate_number: value },
  });
  if (outcome.error) {
    if (outcome.error.context?.status === 429 || isThrottleRefusal(outcome.error.message)) {
      return { kind: 'throttled' };
    }
    return { kind: 'unavailable' };
  }

  const rows = rowsFromPayload(outcome.data);
  return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
}
