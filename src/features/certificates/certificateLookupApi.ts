// Public certificate lookup API. One SQL shape only: the reviewed two-argument
// public_certificate_lookup(p_search_mode, p_search_value), which carries the
// rollout gate, the keyed national-ID match and the PUB-04 field list.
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
  return /not enabled|not configured|could not find the function|schema cache|permission denied/i.test(
    message,
  );
}

export async function lookupCertificates(
  client: RpcClient,
  mode: LookupMode,
  rawValue: string,
): Promise<LookupOutcome> {
  const value = rawValue.trim();
  if (!value) return { kind: 'not_found' };

  const result = await client.rpc('public_certificate_lookup', {
    p_search_mode: mode,
    p_search_value: value,
  });
  if (result.error) {
    return isThrottleRefusal(result.error.message) ? { kind: 'throttled' } : { kind: 'unavailable' };
  }

  const rows = normaliseRows(result.data);
  return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
}
