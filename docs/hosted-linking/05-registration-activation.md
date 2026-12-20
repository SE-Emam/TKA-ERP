# 05: Turning registration on

Status: prepared, not activated. Written for whoever does this, including someone
who was not part of the build. Follow it in order; nothing here opens the
admissions gate until step 7.

Two rules for the whole list: no secret goes into a chat message, an issue or a
commit, and nothing is tested with a real family's data. Use a synthetic student.

## 0. Before you start

- The registration work is merged to `main` and CI is green on that commit.
- You have the project's connection string and dashboard access (see
  `04-emam-steps.md` steps 1 and 2).
- You know which Supabase project is the real one. Applying these to the wrong
  project is the one mistake that cannot be undone by re-running a script.

## 1. Apply the migrations, in filename order

Five migrations belong to registration. The first four change data or schema; the
last adds the triggers that feed the students sheet.

| Order | File | What it does |
|---|---|---|
| 1 | `20261239000000_admissions_registration_model.sql` | Study mode and privacy on the application, the grade column, the duplicate key, the Arabic name, the group's mode, the offline gate, `student_media`, the private `student-photos` bucket, the students-sheet outbox |
| 2 | `20261240000000_tech_english_age_band.sql` | Tech English carries ages 7-18 |
| 3 | `20261241000000_admissions_public_intake.sql` | The per-source counter for the public intake |
| 4 | `20261242000000_admission_approval_transaction.sql` | Approval binds, grants and enrols in one transaction; the service-role email lookup |
| 5 | `20261243000000_students_sheet_events.sql` | The three triggers that enqueue a students-sheet row |

Use `scripts/apply-hosted-migrations.sh` or apply each file by hand in the order
above. Do not run `supabase db push` (see `01-migration-order.md` for why).

**Check:** after the last one, the first query answers 4 (the four new columns on
`admissions`) and the second answers 3 (the three new tables):

```sql
select count(*) from information_schema.columns
where table_name = 'admissions' and column_name in ('study_mode', 'study_privacy', 'school_grade', 'duplicate_key_hmac');

select count(*) from information_schema.tables
where table_name in ('student_media', 'students_sheet_outbox', 'admissions_source_throttle');
```

## 2. Deploy the functions

Each one is deployed from the repository, and each fails closed when a key it
needs is missing — so a half-deployed function refuses work rather than doing it
wrongly.

| Function | What it does | Needs |
|---|---|---|
| `admissions-submit` | The public form's only write path: validates, seals, writes | `ADMISSIONS_ENCRYPTION_KEY_V1`, `ADMISSIONS_ENCRYPTION_KEY_CURRENT_VERSION`, `ADMISSIONS_DUPLICATE_KEY_V1` |
| `admission-approve` | Approval in one action: invites the email, binds, grants, enrols | `ADMISSIONS_ENCRYPTION_KEY_V1`, `SITE_URL` |
| `student-photo` | The only path in and out of the private bucket | (service role only) |
| `student-national-id` | The trusted writer for the fourteen digits | `NATIONAL_ID_ENCRYPTION_KEY`, `NATIONAL_ID_LOOKUP_KEY`, and `ADMISSIONS_ENCRYPTION_KEY_V1` for the student path |
| `students-sheet-sync` | Drains the outbox; the nightly reconcile | `ADMISSIONS_ENCRYPTION_KEY_V1`, `NATIONAL_ID_ENCRYPTION_KEY`, `STUDENTS_SHEET_URL`, `STUDENTS_SHEET_SECRET` |

## 3. The secrets that must exist before the gate opens

All 32 bytes unless it says otherwise, base64 or 64 hex characters. Names are in
`.env.example`; values exist only in the function environment.

| Secret | Used by | Purpose | Rotation |
|---|---|---|---|
| `ADMISSIONS_ENCRYPTION_KEY_V1` | `admissions-submit`, `admission-approve`, `student-national-id`, `students-sheet-sync` | Seals and opens the applicant blob | New version, then re-seal; `applicant_data_key_version` makes old rows readable |
| `ADMISSIONS_ENCRYPTION_KEY_CURRENT_VERSION` | `admissions-submit` | The version new rows carry (starts at 1) | Bump when a new key is added |
| `ADMISSIONS_DUPLICATE_KEY_V1` | `admissions-submit` | The HMAC behind the duplicate-application check | Changing it releases every duplicate key at once; do it only with a re-index plan |
| `NATIONAL_ID_ENCRYPTION_KEY` | `student-national-id`, `students-sheet-sync` | Seals and opens the fourteen digits | `docs/key-rotation-national-id.md` |
| `NATIONAL_ID_LOOKUP_KEY` | `student-national-id` | The HMAC index that finds a student by number | Same document |
| `STUDENTS_SHEET_URL`, `STUDENTS_SHEET_SECRET` | `students-sheet-sync` | Rodaina's webhook and the secret it checks | Rodaina's side; change both together |
| `SITE_URL` | `admission-approve` | Where an invited student lands | Not a secret |

**Check:** every function's dashboard shows a recent successful deploy and no
`config_missing` in its logs.

## 4. Check the bucket

`20261239000000` creates the bucket, so this is a check, not a step. It must be
private, 2 MB, and three types:

```sql
select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'student-photos';
```

Expected: `false`, `2097152`, and exactly `image/jpeg`, `image/png`, `image/webp`.
There should be no policy on `storage.objects` for this bucket: with none, only
the service role reaches a child's photo.

## 5. Verify on a synthetic student, before any staff use it

Create the student with made-up data. Every step says what to look for.

1. **A public application.** Open `/ar/admissions` with the gate still closed and
   confirm the form is hidden. Then open the gate temporarily only if you are
   ready for real applications — otherwise skip to the next step and use the
   dashboard to insert a test admission row instead.
2. **Approve it** from the admin screen. Watch for three things: the invited
   email arrives, the student can open the student page, and the group placement
   exists. *The invite email is one of the two things no local test proves.*
3. **Upload the photo** from the student page. Watch for: the upload succeeds,
   the row appears in `student_media`, and the picture opens through the
   short-lived link. *The storage round trip is the other thing no local test
   proves.*
4. **Enter the national ID** from the same card. The family types fourteen
   digits; the date of birth must come from the application, not from the person.
5. **Check the sheet** once Rodaina's webhook is live: one row in الطلاب with the
   full national ID as the key, and one note in ملاحظات المزامنة per attempt.
6. **Check the logs**: no name, no phone number, no national ID, no email in any
   function log line.

If any of those fail, stop and close the gate (step 7 has the line) before
looking for the cause.

## 6. The nightly reconcile: an open hosting decision

The function has a `reconcile` mode that drains the outbox again and reports how
many rows are held, failed, or missing for approved students. **Nothing calls it
on a schedule yet**, and this repository has no scheduler. Where it runs is a
hosting decision, not a code decision. The options, with what each costs:

| Option | What it needs | What it costs |
|---|---|---|
| A Supabase scheduled function | A schedule in the project; the function is already deployed | Simplest, but the schedule lives in the dashboard and is not in the repository |
| A cron entry on any always-on box | The box, and the secret in its environment | One more machine to keep alive, and the secret exists in two places |
| A GitHub Actions schedule | A workflow file with the URL and secret as repository secrets | The workflow file needs Workflows permission to push, which the current GitHub app does not have |

Until one is chosen: rows still send on the next drain (each event is sent as it
happens), but a **held** row — approved with no national ID yet — is only retried
when something calls the function, and nobody gets the nightly counts. That is
degraded, not broken, and it should be said out loud rather than assumed away.

## 7. Open the gate

Only when steps 1 to 5 pass, and only when Emam says so:

```sql
update public.admissions_config set accepting = true, updated_at = now() where id = 1;
```

Offline study stays closed until he opens it separately:

```sql
update public.admissions_config set offline_open = true, updated_at = now() where id = 1;
```

**After opening:** watch the first day's applications in the admin queue, the
`students_sheet_outbox` for `failed` rows, and the function logs for codes
(`throttled`, `outside_band`, `duplicate_application`, `offline_closed`).

## 8. If something goes wrong

- Closing the gate is the same line with `false`. It takes effect on the next
  request; nothing is cached.
- A `failed` outbox row is retried automatically with a growing delay. If a row
  keeps failing, the reason is in its `last_error_code` and in the sheet's second
  tab, never in a log line with a value in it.
- If a photo must come down immediately, the photo function deletes the object
  and its row; the bucket has no public link, so there is nothing else to purge.

## What no local test proves

Three things need the real environment, and each has a step above:

1. The invite email actually arrives (step 5.2).
2. A photo actually stores and its signed link opens (step 5.3).
3. Rodaina's Apps Script actually writes the two tabs (step 5.5).

Everything else — the validation, the sealing, the band, the offline refusal, the
duplicate key, the approval transaction, the counter, the triggers and the sync
decisions — is covered by tests that run without a network.
