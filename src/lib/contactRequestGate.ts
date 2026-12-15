import { isSupabaseConfigured, supabase } from './supabase/client';

/**
 * Whether the guardian contact request intake accepts new requests.
 *
 * The database owns the answer: `public.contact_requests_accepting()` returns a
 * single boolean and nothing else, and the insert policy refuses every write
 * while it is false. The UI reads the same switch so a visitor is never shown a
 * form that cannot be saved.
 *
 * `unavailable` is its own state, not `closed`: when the backend is missing or
 * the check fails we say so instead of pretending the form is open or shut.
 */
export type ContactRequestGate = 'open' | 'closed' | 'unavailable';

export async function readContactRequestGate(): Promise<ContactRequestGate> {
  if (!isSupabaseConfigured || !supabase) return 'unavailable';

  try {
    const { data, error } = await supabase.rpc('contact_requests_accepting').retry(false);
    if (error) return 'unavailable';
    return data === true ? 'open' : 'closed';
  } catch {
    return 'unavailable';
  }
}
