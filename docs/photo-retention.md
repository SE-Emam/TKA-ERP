# Student photo: retention and access

Status: draft for Emam's approval. The parts a person must act on are written in
plain language; the parts that are still open are marked **decision**, and the
one sentence he has to accept or change is in its own box.

## What is stored, and where

One photo per student, and nothing else:

| What | Where |
|---|---|
| The picture itself | A private storage bucket, `student-photos`. No public link exists, and nobody can list it |
| A record of it | One row in `student_media`: the storage key, the verified type and size, the dimensions, who uploaded it, and when |

The storage key is `students/<student-id>/<random>.<ext>`. Nothing about the
child is in it: no name, no phone number, no national ID. The photo is never
copied into the students sheet — the sheet gets the student id, never the picture
and never a link to it.

The photo is not part of the application. A family uploads it from the student
page **after** approval, so the academy never holds a picture of a child it has
not admitted, and there is no abandoned-application photo to clean up.

## Who may see it

Enforced today: an administrator only. That is the interim rule set on
2026-12-20 while D8 is open. Every look at a photo goes through one function that
checks the caller first and then issues a link that expires in 60 seconds; there
is no other way in.

**decision (D8)** — whether the student may see their own photo, and whether the
trainer of the student's group may. The proposal that was set aside for now was:
administrator, the student, and the trainer of the student's group; supervisors
not by default. Whichever way it goes, it is one table in one file, and nothing
else in the system reads a role to answer this question.

## While the student is enrolled

The photo is kept. If the student uploads a new one, the old object is deleted at
that moment — the bucket holds one picture per student, not a history.

## When the student leaves

**decision (D11)** — this is the half that is still open, and it is the only part
of this page that needs a sentence rather than a procedure.

> **For Emam, one sentence to accept or change:** a student's photo is deleted
> twelve months after their account is closed, and only the record that it was
> deleted is kept.

If he prefers a different period, the number changes and nothing else does. If he
prefers deletion at closure, that is the same procedure with a zero-month wait.

The procedure behind that sentence, whoever runs it:

1. Once a month, the administrator lists the students whose account was closed
   more than the agreed period ago and who still have a photo. The list is a
   count and student ids, nothing else.
2. For each one, the administrator deletes the object and its `student_media`
   row through the same function that manages photos.
3. The deletion is noted in the audit trail with the date and the reason code
   `retention`. The note carries the student id and the date, never the picture
   and never a personal value.
4. If the storage deletion succeeds but the row delete fails, the row is the
   record that something was missed: the next month's list shows it again.

Nothing else is kept. There is no backup copy of the picture inside the
application, and no thumbnail.

## If a family asks for deletion

The route is the academy's own phone and WhatsApp, the same channel every other
request uses. The administrator deletes the photo the same way, notes the date,
and confirms to the family on the channel they used. A family does not need an
account to ask, and the request is not refused because the student is still
enrolled.

## What the privacy page has to say

Once a photo is stored, the privacy page must say so and say for how long. The
copy to approve is in `docs/privacy-page-photo-copy.md`; it is a copy change, not
a technical one.

## What is enforced by code, and what is a promise

| Rule | Enforced by |
|---|---|
| No public link, no listing | The bucket is private and has no client policy; only the photo function reaches it |
| 60-second links | The function signs each URL for 60 seconds |
| One photo per student | A unique constraint on the student and the kind |
| Type, size and dimensions | Checked from the bytes in the function, and again in the browser before upload |
| No metadata in the stored file | The browser re-encodes the photo before it is sent, which drops the phone's stored data including the location |
| Deletion after the period | **A promise, not code.** Nothing deletes a photo automatically today; the monthly list and the administrator do it |

That last line is the honest one: the retention period is a procedure until
someone builds a scheduled deletion, and the procedure is only as reliable as the
monthly check.
