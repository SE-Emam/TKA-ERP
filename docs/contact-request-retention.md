# Guardian contact requests: retention and access policy (draft)

Status: draft for Emam's approval. Nothing here is enforced by code except where
it says so; the parts that need a decision are marked **decision**.

## What is stored

`public.contact_requests`, five fields and a status:

| Field | Why it exists |
|---|---|
| `guardian_name` | so staff know who to ask for on the call |
| `phone` | the only way back to the family; the whole point of the intake |
| `course_id` | which programme the family asked about |
| `locale` | which language to call in |
| `consent_given` | proof the family asked to be contacted |
| `status` | new, contacted, closed |

Not stored, by design and by constraint: national ID, date of birth, address,
student name, documents, prices. Those belong to the staff-assisted registration
that follows the first call, on the encrypted path.

## Who may read it

Enforced today: an administrator, or a supervisor holding an active
`admissions.review` grant. No other role, no anonymous read, no update except
the status, and no delete for anyone. A visitor cannot read back even their own
row: the insert policy grants no SELECT.

**decision** — the named staff owner of the queue, and whether the
`admissions.review` grant is the right key or a narrower `contact_requests.read`
key should exist.

## How long it is kept

Proposal:

- A request that is still `new` after 30 days is either contacted or closed.
- A `closed` request is deleted 90 days after it was closed. The phone number is
  the only personal data and it has done its job.
- A request whose family enrolled becomes an enrolment, and the enrolment's own
  retention rules apply from that point, not these.
- Nothing is kept for marketing, and nothing is shared with a third party.

**decision** — the 90-day figure, and whether a closed request should be
anonymised instead of deleted so that counts survive.

## Deletion on request

**decision** — the route a family uses to ask for deletion (the academy phone
number is the obvious one), who actions it, and how it is recorded. Proposal: an
administrator deletes the row and notes the date in the audit trail; the request
id is not personal data.

## Export and access review

**decision** — whether anyone may export the queue at all. Proposal: no export;
staff read the queue screen, and any list that leaves the building is a decision
made once, in writing.

## Enforcement status

- Gate closed by default, insert policy requires it: enforced in
  `20261223000000_guardian_contact_requests.sql`.
- Per-phone limit of 5 per 24 hours: enforced by trigger.
- Per-source limit: enforced by the `contact-request` edge function's counter,
  once that function is the path the page uses.
- Deletion after 90 days: **not implemented**. It needs a scheduled job, which
  needs a hosted project. Until then the policy is a commitment, not a control.
- Notification that a request arrived: implemented as a hook with no webhook
  configured, so today it is silent by configuration.

## What Emam has to sign off

1. The 90-day deletion window and whether closed rows are deleted or anonymised.
2. The named staff owner and the response time promised on the page.
3. Whether any export is allowed.
4. The deletion route and who actions it.
5. Confirmation that the intake's purpose is exactly "we will call you about this
   programme" and nothing else, because that is what the consent text says.
