// Public certificate lookup API, compatible with both deployed SQL shapes:
//  - legacy single-argument public_certificate_lookup(p_certificate_number)
//  - reviewed two-argument version with the rollout gate + national-ID support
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
  | { kind: 'unavailable' };

// Structurally compatible with supabase-js: the builder is thenable but is not
// typed as a Promise, so we accept anything awaitable.
export type RpcResult = { data: unknown; error: { message: string } | null };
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

  // National ID is only served by the reviewed (two-argument, gated) function.
  if (mode === 'number') {
    const modern = await client.rpc('public_certificate_lookup', {
      p_search_mode: 'number',
      p_search_value: value,
    });
    if (!modern.error) {
      const rows = normaliseRows(modern.data);
      return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
    }
    if (isServiceUnavailable(modern.error.message) && /could not find the function|schema cache/i.test(modern.error.message)) {
      // Deployed project still carries the legacy signature only.
      const legacy = await client.rpc('public_certificate_lookup', { p_certificate_number: value });
      if (legacy.error) {
        return isServiceUnavailable(legacy.error.message)
          ? { kind: 'unavailable' }
          : { kind: 'unavailable' };
      }
      const rows = normaliseRows(legacy.data);
      return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
    }
    return { kind: 'unavailable' };
  }

  const modern = await client.rpc('public_certificate_lookup', {
    p_search_mode: 'national-id',
    p_search_value: value,
  });
  if (modern.error) return { kind: 'unavailable' };
  const rows = normaliseRows(modern.data);
  return rows.length > 0 ? { kind: 'results', rows: sortNewestFirst(rows) } : { kind: 'not_found' };
}
