-- Guardian contact requests: least-privilege intake and activation gate.
-- Synthetic data only; the whole file runs in one transaction and rolls back.
begin;

-- ---------------------------------------------------------------------------
-- 1. Shape: the table carries the minimal intake and nothing more; the gate
--    exists as a single row that starts closed.
-- ---------------------------------------------------------------------------
do $$
declare
  v_cols text;
  v_config_cols text;
  v_accepting boolean;
begin
  select string_agg(column_name, ',' order by column_name) into v_cols
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'contact_requests';

  if v_cols is distinct from 'consent_given,course_id,created_at,guardian_name,id,locale,phone,status' then
    raise exception 'contact_requests columns changed: %', v_cols;
  end if;

  select string_agg(column_name, ',' order by column_name) into v_config_cols
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'contact_requests_config';

  if v_config_cols is distinct from 'accepting,id,updated_at,updated_by' then
    raise exception 'contact_requests_config columns changed: %', v_config_cols;
  end if;

  select accepting into v_accepting from public.contact_requests_config where id = 1;
  if v_accepting is distinct from false then
    raise exception 'the intake must ship closed; gate reads %', v_accepting;
  end if;

  raise notice 'PASS: minimal intake columns; the activation gate ships closed';
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. RLS is on and forced for both tables; anon holds one INSERT policy on the
--    intake and no policy at all on the gate.
-- ---------------------------------------------------------------------------
do $$
begin
  if not (select relrowsecurity and relforcerowsecurity
            from pg_class where oid = 'public.contact_requests'::regclass) then
    raise exception 'contact_requests does not have RLS enabled and forced';
  end if;
  if not (select relrowsecurity and relforcerowsecurity
            from pg_class where oid = 'public.contact_requests_config'::regclass) then
    raise exception 'contact_requests_config does not have RLS enabled and forced';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'contact_requests'
       and 'anon' = any(roles)
       and cmd <> 'INSERT'
  ) then
    raise exception 'anon holds a non-insert policy on contact_requests';
  end if;

  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'contact_requests_config'
       and 'anon' = any(roles)
  ) then
    raise exception 'anon holds a policy on the activation gate';
  end if;

  raise notice 'PASS: RLS is forced; anon has an insert-only policy and no access to the gate';
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Closed by default: the public boolean says so, the insert is refused, and
--    the refusal is the policy (the INSERT privilege is still held).
-- ---------------------------------------------------------------------------
do $$
begin
  if not has_column_privilege('anon', 'public.contact_requests', 'guardian_name', 'INSERT') then
    raise exception 'anon lost the column INSERT privilege; the closed-gate test would prove nothing';
  end if;
  if has_table_privilege('anon', 'public.contact_requests', 'INSERT') then
    raise exception 'anon holds table-wide INSERT instead of the five intake columns';
  end if;

  execute 'set local role anon';

  if public.contact_requests_accepting() then
    raise exception 'the gate reads open before any administrator opened it';
  end if;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000010', true);
    raise exception 'a request was accepted while the gate was closed';
  exception
    when insufficient_privilege then null;
  end;

  execute 'reset role';
  raise notice 'PASS: the closed gate refuses the public insert';
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The gate row itself is not readable or writable by a client role.
-- ---------------------------------------------------------------------------
do $$
declare
  v_updated integer;
  v_count integer;
begin
  execute 'set local role anon';
  begin
    perform 1 from public.contact_requests_config;
    raise exception 'anon could read the activation gate';
  exception
    when insufficient_privilege then null;
  end;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';

  -- The grant exists, so both refusals must come from the policies.
  select count(*) into v_count from public.contact_requests_config;
  if v_count <> 0 then
    raise exception 'a student read % activation gate rows', v_count;
  end if;

  update public.contact_requests_config set accepting = true;
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'a student flipped the activation gate (% rows)', v_updated;
  end if;
  execute 'reset role';

  if (select accepting from public.contact_requests_config where id = 1) then
    raise exception 'the gate opened through an unauthorised write';
  end if;

  raise notice 'PASS: only an administrator can read or move the gate';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. An administrator opens the gate; the public boolean follows and an insert
--    against a published programme now lands.
-- ---------------------------------------------------------------------------
do $$
declare
  v_updated integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
  if (select count(*) from public.contact_requests_config) <> 1 then
    raise exception 'the administrator cannot read the single gate row';
  end if;
  update public.contact_requests_config
     set accepting = true, updated_at = now(), updated_by = 'aaaaaaaa-0000-0000-0000-000000000001'
   where id = 1;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'the administrator moved % gate rows instead of 1', v_updated;
  end if;
  execute 'reset role';

  execute 'set local role anon';
  if not public.contact_requests_accepting() then
    raise exception 'the public boolean did not follow the open gate';
  end if;

  insert into public.contact_requests (course_id, guardian_name, phone, locale, consent_given)
  values (
    (select id from public.courses where published and mode = 'approval_required' order by slug limit 1),
    'Synthetic Guardian', '+201000000001', 'ar', true
  );
  execute 'reset role';

  raise notice 'PASS: the administrator opens the gate and a public insert lands';
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Even when open, the visitor can never read the row back or change it.
-- ---------------------------------------------------------------------------
do $$
declare
  v_id uuid;
begin
  execute 'set local role anon';

  begin
    perform 1 from public.contact_requests;
    raise exception 'anon could read contact_requests';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000002', true)
    returning id into v_id;
    raise exception 'anon read the inserted row back through RETURNING';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given, status)
    values ('Synthetic Guardian', '+201000000003', true, 'closed');
    raise exception 'anon set the status explicitly';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.contact_requests set status = 'closed';
    raise exception 'anon updated contact_requests';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.contact_requests;
    raise exception 'anon deleted from contact_requests';
  exception
    when insufficient_privilege then null;
  end;

  execute 'reset role';
  raise notice 'PASS: anon creates a request and cannot read, update, delete or set status';
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Field rules refuse junk, missing consent and unsupported locales.
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '12345', true);
    raise exception 'a five-digit phone number was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000004', false);
    raise exception 'a request without consent was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('A', '+201000000005', true);
    raise exception 'a one-character guardian name was accepted';
  exception
    when check_violation then null;
  end;

  begin
    insert into public.contact_requests (guardian_name, phone, locale, consent_given)
    values ('Synthetic Guardian', '+201000000006', 'fr', true);
    raise exception 'an unsupported locale was accepted';
  exception
    when check_violation then null;
  end;

  raise notice 'PASS: phone, consent, name and locale rules refuse junk';
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. A programme that is not published is refused, even with the gate open.
-- ---------------------------------------------------------------------------
do $$
declare
  v_unpublished uuid;
begin
  update public.courses set published = false
   where id = (select id from public.courses where published order by slug limit 1)
  returning id into v_unpublished;

  execute 'set local role anon';
  begin
    insert into public.contact_requests (course_id, guardian_name, phone, consent_given)
    values (v_unpublished, 'Synthetic Guardian', '+201000000007', true);
    raise exception 'a request referenced an unpublished programme';
  exception
    when insufficient_privilege then null;
  end;
  execute 'reset role';

  raise notice 'PASS: an unpublished programme cannot be referenced';
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. A signed-in student (no staff role) reads nothing and changes nothing.
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
  v_updated integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';

  select count(*) into v_count from public.contact_requests;
  if v_count <> 0 then
    raise exception 'a student read % contact requests', v_count;
  end if;

  update public.contact_requests set status = 'closed';
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'a student updated % contact requests', v_updated;
  end if;

  execute 'reset role';
  raise notice 'PASS: a student cannot read or update the request queue';
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. The administrator reads the queue and may only move the status.
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
  v_updated integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';

  select count(*) into v_count from public.contact_requests;
  if v_count < 1 then
    raise exception 'the administrator could not read the request queue';
  end if;

  update public.contact_requests set status = 'contacted' where phone = '+201000000001';
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'the administrator updated % rows instead of 1', v_updated;
  end if;

  begin
    update public.contact_requests set guardian_name = 'Rewritten' where phone = '+201000000001';
    raise exception 'the administrator rewrote an intake field';
  exception
    when insufficient_privilege then null;
  end;

  begin
    delete from public.contact_requests where phone = '+201000000001';
    raise exception 'the administrator deleted a request';
  exception
    when insufficient_privilege then null;
  end;

  execute 'reset role';
  raise notice 'PASS: the administrator reads the queue, moves the status, and cannot rewrite or delete';
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. The admissions.review grant opens the queue; revoking it closes it.
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';

  select count(*) into v_count from public.contact_requests;
  if v_count <> 0 then
    raise exception 'a supervisor without admissions.review read % requests', v_count;
  end if;

  execute 'reset role';

  insert into public.supervisor_grants (supervisor_id, permission_key, scope_type, scope_id, granted_by)
  values ('aaaaaaaa-0000-0000-0000-000000000002', 'admissions.review', 'admissions', null,
          'aaaaaaaa-0000-0000-0000-000000000001');

  execute 'set local role authenticated';
  select count(*) into v_count from public.contact_requests;
  if v_count < 1 then
    raise exception 'an active admissions.review grant did not open the queue';
  end if;

  execute 'reset role';

  update public.supervisor_grants
     set revoked_at = now()
   where supervisor_id = 'aaaaaaaa-0000-0000-0000-000000000002'
     and permission_key = 'admissions.review';

  execute 'set local role authenticated';
  select count(*) into v_count from public.contact_requests;
  if v_count <> 0 then
    raise exception 'a revoked admissions.review grant still read % requests', v_count;
  end if;

  execute 'reset role';
  raise notice 'PASS: admissions.review opens the queue and revocation closes it';
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. A suspended account loses the queue and the gate.
--     This migration sorts after A5, so A5's own sweep cannot cover these
--     tables; the guard is applied in the migration and asserted here.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_count integer;
  v_updated integer;
begin
  if to_regprocedure('public.is_current_account_active()') is null then
    raise exception 'public.is_current_account_active() is missing: A5 must be applied before this migration';
  end if;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  execute 'set local role authenticated';
  select count(*) into v_count from public.contact_requests;
  if v_count < 1 then
    raise exception 'an active administrator could not read the queue';
  end if;
  execute 'reset role';

  -- Suspend the account the way A5 does: the newest account_states row wins.
  insert into public.account_states (user_id, status, changed_by, reason_code, changed_at)
  values (v_admin, 'suspended', v_admin, 'synthetic_test', now() + interval '1 second');

  execute 'set local role authenticated';
  select count(*) into v_count from public.contact_requests;
  if v_count <> 0 then
    raise exception 'a suspended account read % contact requests', v_count;
  end if;

  update public.contact_requests set status = 'closed';
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'a suspended account updated % contact requests', v_updated;
  end if;

  update public.contact_requests_config set accepting = false;
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'a suspended account moved the gate (% rows)', v_updated;
  end if;
  execute 'reset role';

  insert into public.account_states (user_id, status, changed_by, reason_code, changed_at)
  values (v_admin, 'active', v_admin, 'synthetic_test', now() + interval '2 seconds');

  execute 'set local role authenticated';
  select count(*) into v_count from public.contact_requests;
  if v_count < 1 then
    raise exception 'access did not return after the account was reactivated';
  end if;
  execute 'reset role';

  raise notice 'PASS: a suspended account loses the queue and the gate, and regains them when reactivated';
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Abuse control: a sixth request from one number inside 24 hours is refused.
-- ---------------------------------------------------------------------------
do $$
declare
  i integer;
begin
  execute 'set local role anon';

  for i in 1..5 loop
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000099', true);
  end loop;

  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000099', true);
    raise exception 'a sixth request from one number was accepted';
  exception
    when sqlstate 'PT429' then null;
  end;

  execute 'reset role';
  raise notice 'PASS: the per-number throttle refuses a sixth request in 24 hours';
end;
$$;

-- ---------------------------------------------------------------------------
-- 14. Closing the gate again stops every public insert, whatever the UI shows.
-- ---------------------------------------------------------------------------
do $$
begin
  update public.contact_requests_config set accepting = false where id = 1;

  execute 'set local role anon';
  begin
    insert into public.contact_requests (guardian_name, phone, consent_given)
    values ('Synthetic Guardian', '+201000000011', true);
    raise exception 'a request was accepted after the gate closed';
  exception
    when insufficient_privilege then null;
  end;
  execute 'reset role';

  raise notice 'PASS: closing the gate stops the public insert again';
end;
$$;

select count(*) as synthetic_contact_requests from public.contact_requests;

rollback;
