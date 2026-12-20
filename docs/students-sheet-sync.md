# The students sheet: what the sync sends

Rodaina owns the sheet and the Apps Script behind it. This page is the contract
between that script and `students-sheet-sync`: the two tabs, the columns in her
order, and what each cell means. It carries no sample rows and no real data.

Status: prepared, not connected. The webhook URL and the shared secret are
function environment variables (`STUDENTS_SHEET_URL`, `STUDENTS_SHEET_SECRET`);
only their names are in `.env.example`.

## How a row gets there

1. One of three things happens: an application is approved, it is withdrawn, or
   the national ID and the photo are both in.
2. A trigger writes one row to `students_sheet_outbox`, keyed by
   `<event>:<id>`, so a repeated event cannot append a second row.
3. `students-sheet-sync` sends every due row and marks it sent, failed or held.
   A failed row is retried from the outbox with a growing delay (1, 5, 15, 60
   minutes, then six hours).
4. The nightly pass drains again and reports three counts: held, failed, and
   approved students with no row at all.

**Held** is the one real consequence of the sheet's key: the key is the national
ID, so a student approved but not yet complete has no key and no row. The sync
holds that event instead of writing a placeholder, and the nightly count says how
many are waiting.

## Tab 1 — الطلاب

One row per student. The columns are Rodaina's, in her order:

| # | Column | What fills it |
|---|---|---|
| 1 | الرقم القومي (the key) | The sealed national ID, opened by the sync for the moment of sending |
| 2 | اسم الطالب بالعربية | The Arabic name field |
| 3 | Student Name (English) | The English name field |
| 4 | تاريخ الميلاد | Date of birth, from the sealed application |
| 5 | الكورس | The course title (English until Arabic course titles are added to the data) |
| 6 | نظام الدراسة (online / offline) | The study mode on the application |
| 7 | الخصوصية (group / private) | The privacy choice on the application |
| 8 | العنوان | The address line |
| 9 | الصف الدراسي | The school grade code, blank until the list is approved |
| 10 | هاتف ولي الأمر | Guardian phone |
| 11 | واتساب للمتابعة | WhatsApp number |
| 12 | البريد الإلكتروني | Email |
| 13 | حالة الصورة | `uploaded` or `not provided` |
| 14 | مرجع الصورة الداخلي | The student id — never a signed URL, which expires |
| 15 | حالة الموافقة | `pending`, `approved`, `rejected` or `withdrawn` |
| 16 | دور الطالب | `granted` or `not granted` |
| 17 | تاريخ التسجيل | When the application was submitted |
| 18 | تاريخ الموافقة | When it was approved |
| 19 | تاريخ إكمال الرقم القومي والصورة | The later of the two completion times, so the cell means "both are in" |
| 20 | آخر مزامنة | Written by the sync |
| 21 | حالة المزامنة | `ok` on a row the sync wrote |
| 22 | ملاحظات | Staff free text. The sync never writes this column |

The payload is `{ tab: "students", eventKey, row: { … } }`, with the row keyed by
stable English codes in the same order (`studentNationalId`, `studentNameAr`,
`studentNameEn`, `dateOfBirth`, `course`, `studyMode`, `studyPrivacy`, `address`,
`schoolGrade`, `guardianPhone`, `whatsapp`, `email`, `photoStatus`,
`photoReference`, `approvalStatus`, `studentRole`, `registeredAt`, `approvedAt`,
`dataCompletedAt`, `lastSyncAt`, `syncStatus`). `eventKey` is what makes a retry
safe: the script should update the row with that key rather than append.

## Tab 2 — ملاحظات المزامنة

One row per sync attempt, and nothing else:

| Field | What it holds |
|---|---|
| `time` | When the attempt happened |
| `key` | The national ID the attempt was about, or empty when the row was held |
| `event` | `approved`, `data_completed` or `withdrawn` |
| `outcome` | `sent`, `failed` or `held` |
| `errorCode` | `national_id_missing`, `row_unavailable` or `send_failed`, empty on success |
| `attempt` | Which attempt this was |

The payload is `{ tab: "sync", note: { … } }`. Never a name, never a phone
number, never a payload — this tab is a diagnostic log, not a copy of the data.

## What never leaves the function

- No personal value reaches a log line, an error message or a report. The
  function logs a code, and the codes are a closed list.
- The outbox holds identifiers: an event key, a student id, an admission id, an
  attempt count and an error code.
- The full national ID exists in the clear only inside the sending function, and
  only for the moment of sending. Every page and certificate keeps showing the
  masked value.
