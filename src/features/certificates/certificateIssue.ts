// The certificate issuance screen's pure rules.
//
// Owner-approved 2026-12-24: the printed name is English, and the certificate
// shows the issue date in the language of the page that opened it. Kept out of
// the component so the rules can be tested without React.

/** The English name a certificate can print: letters, spaces, dots, hyphens. */
export function printableNameFrom(displayName: string): string {
  const trimmed = (displayName ?? '').trim();
  return /^[A-Za-z][A-Za-z .,'-]*$/.test(trimmed) ? trimmed : '';
}

/** The issue date as the page shows it, or a dash when there is none. */
export function formatIssueDate(value: string | null, locale: string): string {
  if (!value) return '\u2014';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '\u2014';
  return date.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
