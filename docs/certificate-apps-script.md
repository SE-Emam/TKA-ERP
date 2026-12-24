# The certificate Apps Script: it prints the number, it no longer mints one

Status: written to be pasted into the sheet's Apps Script editor. **Not run
against the live sheet.** The owner or Rodaina applies it, and the checklist at
the end says how to tell it works.

## Why it changes

Until 2026-12-24 the sheet minted the certificate number and the platform stored
whatever it was given (owner decision 2026-11-06, migration
`20261114000000_security_hardening_grants_and_numbering.sql`). The owner's
decision of 2026-12-24 moves numbering into the database: one series, atomic,
gapless, one authority. From then on the sheet **prints the number it is given**
and refuses to invent one.

If the sheet keeps minting, two numbers exist for one certificate and the series
in the database is no longer the record of what is on paper. That is the failure
this change prevents.

## The contract

The edge function `issue-certificate-google` forwards exactly these fields, in
this order:

| Field | Shape | Notes |
| --- | --- | --- |
| `Name` | letters, spaces, `.` `'` `-` | the name as printed, in English |
| `ID` | 14 digits | national ID; validated, never logged or echoed |
| `Date` | `YYYY-MM` | issue month |
| `Program` | short value | e.g. `Python` |
| `Level` | short value | e.g. `Level One` |
| `MK` | short value | the MK code |
| `Serial` | exactly 6 digits | **new**: the number minted by `public.issue_certificate` |

A request without a valid `Serial` is refused before it reaches the script.

## The script

Paste this into the sheet's Apps Script editor, replacing the existing `doPost`.
It keeps the sheet's existing columns and adds `Serial` to the row it writes.

```javascript
/**
 * TKA Egypt certificate printing.
 *
 * The number comes from the platform. This script never generates one: a
 * request without a six-digit Serial is refused, and a Serial that is already
 * on the sheet is refused too, so the same number cannot print twice.
 *
 * The national ID is written to the sheet because the sheet is the academy's
 * own record; it is never logged and never returned in a response.
 */
var SHEET_NAME = 'Sheet1';
var SERIAL_PATTERN = /^\d{6}$/;

function doPost(e) {
  var params = (e && e.parameter) || {};

  var serial = String(params.Serial || '').trim();
  if (!SERIAL_PATTERN.test(serial)) {
    return json({ ok: false, error: 'missing or invalid Serial' });
  }

  var name = String(params.Name || '').trim();
  var id = String(params.ID || '').trim();
  var month = String(params.Date || '').trim();
  var program = String(params.Program || '').trim();
  var level = String(params.Level || '').trim();
  var mk = String(params.MK || '').trim();

  if (!name || !/^\d{14}$/.test(id) || !/^\d{4}-\d{2}$/.test(month) ||
      !program || !level || !mk) {
    return json({ ok: false, error: 'incomplete request' });
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      return json({ ok: false, error: 'sheet not found' });
    }

    // Column order: Name | ID | Date | Program | Level | MK | Serial
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      var serials = sheet.getRange(2, 7, lastRow - 1, 1).getValues();
      for (var i = 0; i < serials.length; i += 1) {
        if (String(serials[i][0]).trim() === serial) {
          return json({ ok: false, error: 'serial already printed' });
        }
      }
    }

    sheet.appendRow([name, id, month, program, level, mk, serial]);
    SpreadsheetApp.flush();

    return json({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function json(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
```

## What to check after applying it

1. Issue a certificate in the admin area. The screen shows the number it minted
   (for example `400226`).
2. Send that number to the script with the student's fields. The row appears on
   the sheet with `400226` in the Serial column.
3. Send the same number again. The script answers `serial already printed` and
   writes nothing.
4. Send a request with no `Serial`. The script answers `missing or invalid
   Serial` and writes nothing.
5. The database and the sheet now agree: `select series, last_number from
   public.certificate_series` shows the highest number handed out, and the sheet
   shows the same number on the printed row.

## What is not covered here

- The script above is written against the column order this repository's edge
  function sends. If the live sheet has a different column order, change the
  `appendRow` list and the Serial column index (`getRange(2, 7, ...)`) together.
- The template merge (the Certificate tab) is untouched: it reads the row, so it
  picks up the serial like any other column.
- Nothing here issues a certificate. The number must come from the admin area
  first; that is the point.
