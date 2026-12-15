-- ===========================================================================
-- A2 — approving an assessment must follow the trainer's assignment
-- Security review 2026-12-14, finding A2. Owner-approved fix order
-- (2026-12-14, item 2).
-- ===========================================================================
-- `record_assessment` was already scoped to the assigned group by migration
-- 20261115000000 (rpc_schema_drift_fixes), which derives the group and the
-- assignment from the enrollment and refuses a trainer who is not assigned to
-- it. `approve_assessment` was not revisited in that migration: it still asks
-- only whether the caller holds the trainer role, so any trainer account can
-- approve an unapproved assessment belonging to any group.
--
-- Approval is what turns an attempt into certificate eligibility (approved,
-- final, at or above the passing score), so an approval outside the assigned
-- group is a write across another trainer's scope.
--
-- This migration changes one function. It does not touch the assessment write
-- policies: `authenticated` holds no INSERT or UPDATE privilege on
-- public.assessments (migration 20261109000000 revoked table writes and
-- granted insert on three intake tables only), and the lifecycle trigger
-- already rejects every update except a single approval transition, so those
-- policies cannot be reached by a client. Widening table privileges later
-- would need its own review.
--
-- Deliberately unchanged: `record_assessment` still accepts its approve flag,
-- so the assigned trainer can record and approve in one step, which is what the
-- trainer screen does today. Whether approval should be a separate actor is a
-- product decision, not an access-control fix.
-- ===========================================================================

begin;

create or replace function public.approve_assessment(p_assessment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_assessment record;
begin
  if v_actor is null then raise exception 'not authenticated'; end if;

  select a.id, a.group_id, a.approved_at
    into v_assessment
    from public.assessments a
   where a.id = p_assessment_id;

  if not found then
    raise exception 'assessment not found';
  end if;

  -- An administrator may approve on behalf of the assigned trainer. A trainer
  -- must hold an active assignment for the group the assessment belongs to.
  if not (
    public.is_admin()
    or (
      public.is_trainer()
      and exists (
        select 1
          from public.trainer_assignments ta
         where ta.trainer_id = v_actor
           and ta.group_id = v_assessment.group_id
           and ta.ended_at is null
      )
    )
  ) then
    raise exception 'not authorized: المدرب غير مُسند لهذه المجموعة';
  end if;

  update public.assessments
     set approved_at = now(), approved_by = v_actor
   where id = p_assessment_id
     and approved_at is null;

  if not found then
    raise exception 'assessment not found or already approved';
  end if;
end;
$$;

commit;
