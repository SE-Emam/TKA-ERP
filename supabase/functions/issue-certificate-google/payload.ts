// Pure rules for the certificate-issuance request (finding G5).
//
// The form, the sheet and the Apps Script share one contract:
//   Sheet1 columns Name | ID | Date | Program | Level | MK | Serial
//   (the Certificate tab adds the masked ID and the merge outputs)
// so this module validates exactly those seven fields and nothing else. It is
// free of Deno and network APIs, which is what lets the unit tests exercise it
// without a running function or a live endpoint.
//
// Serial joined the contract on 2026-12-24 (owner-approved, relayed by
// Rodaina): the number is minted by the database from the certificate series,
// so the sheet prints the number it is given and no longer mints one. A request
// without a serial is refused here rather than reaching a script that would
// have to invent one.
//
// The national ID is validated but never returned, logged or echoed: the only
// thing that leaves this module is the allow-listed field set.

export const ISSUE_FIELDS = ['Name', 'ID', 'Date', 'Program', 'Level', 'MK', 'Serial'] as const;
export type IssueField = (typeof ISSUE_FIELDS)[number];

export const MAX_NAME_LENGTH = 80;
export const MAX_FIELD_LENGTH = 40;

/** Letters, spaces and the punctuation a real name can carry. */
const NAME = /^[A-Za-z][A-Za-z .'-]*$/;
/** Egyptian national ID: exactly fourteen digits. */
const NATIONAL_ID = /^\d{14}$/;
/** <input type="month"> sends YYYY-MM. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The certificate number: six digits, minted by public.issue_certificate. */
const SERIAL = /^\d{6}$/;
/** Programme, level and MK are short sheet values, never free prose. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9 .'&+/-]*$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export type IssueRefusal = { ok: false; status: number; error: string };
export type IssueFields = { ok: true; fields: Record<IssueField, string> };

function text(body: Record<string, unknown>, key: IssueField): string | null {
  const value = body[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return String(value).trim();
}

/**
 * Validate the request body against the sheet contract.
 * Every refusal is a fixed message naming the field shape, never the value.
 * Unknown keys are ignored and never forwarded.
 */
export function validateIssuePayload(body: unknown): IssueFields | IssueRefusal {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid payload' };
  }
  const record = body as Record<string, unknown>;

  const name = text(record, 'Name');
  if (!name || name.length < 2 || name.length > MAX_NAME_LENGTH || !NAME.test(name)) {
    return { ok: false, status: 400, error: 'invalid Name' };
  }

  const id = text(record, 'ID');
  if (!id || !NATIONAL_ID.test(id)) {
    return { ok: false, status: 400, error: 'invalid ID' };
  }

  const date = text(record, 'Date');
  if (!date || !MONTH.test(date)) {
    return { ok: false, status: 400, error: 'invalid Date' };
  }

  const serial = text(record, 'Serial');
  if (!serial || !SERIAL.test(serial)) {
    return { ok: false, status: 400, error: 'invalid Serial' };
  }

  for (const key of ['Program', 'Level', 'MK'] as const) {
    const value = text(record, key);
    if (!value || value.length > MAX_FIELD_LENGTH || CONTROL.test(value) || !PLAIN.test(value)) {
      return { ok: false, status: 400, error: `invalid ${key}` };
    }
  }

  return {
    ok: true,
    fields: {
      Name: name,
      ID: id,
      Date: date,
      Program: text(record, 'Program') as string,
      Level: text(record, 'Level') as string,
      MK: text(record, 'MK') as string,
      Serial: serial,
    },
  };
}

/** The exact form body the Apps Script receives, in contract order. */
export function toScriptParams(fields: Record<IssueField, string>): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ISSUE_FIELDS) params.set(key, fields[key]);
  return params;
}
