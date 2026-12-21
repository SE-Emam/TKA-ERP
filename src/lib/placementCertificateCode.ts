// The shape of a placement certificate code, in one place.
//
// The placement test mints ten characters from this alphabet:
//   ABCDEFGHJKMNPQRSTUVWXYZ23456789
// I, L, O, 0 and 1 are left out so a code read off a printed certificate cannot
// be mistyped into a different valid code.
//
// Two pages need this rule: the placement certificate page, which decides
// whether a code in the address is worth looking up, and the academic
// certificate lookup page, which decides whether the value a visitor typed
// belongs to the other kind of certificate and should be handed over. They used
// to carry their own copies of the character class, and one of them said
// A-HJ-NP-Z, which includes L because J-N spans J, K, L, M and N. One function
// means the two pages cannot disagree again.

/** The alphabet the placement test mints codes from: 23 letters and 8 digits. */
export const PLACEMENT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Written as A-H, J-K, M-N, P-Z, 2-9 rather than as A-HJ-NP-Z, because the
 * wider class silently includes L. The unit tests check this class against
 * PLACEMENT_CODE_ALPHABET character by character, in both directions.
 */
const PLACEMENT_CODE_PATTERN = /^[A-HJ-KM-NP-Z2-9]{10}$/;

/** True when the value is a placement certificate code, in either case. */
export function isPlacementCertificateCode(value: string): boolean {
  return PLACEMENT_CODE_PATTERN.test(value.trim().toUpperCase());
}

/**
 * The code as the page should read it: trimmed, any trailing slashes removed,
 * upper case.
 *
 * The router already hands over the bare segment for
 * /placement-test/certificate/<CODE>/, but relying on that is relying on the
 * router's trailing-slash rule. A parent who is sent a certificate link that
 * ends in a slash must see the certificate, not "the code is wrong" on a
 * certificate that exists, so the page normalises what it is given.
 */
export function normalisePlacementCertificateCode(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/\/+$/, '')
    .trim()
    .toUpperCase();
}
