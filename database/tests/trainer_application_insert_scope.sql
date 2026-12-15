-- ===========================================================================
-- A12 regression — a trainer application insert is bound to the caller
-- Security review 2026-12-14, finding A12.
-- ===========================================================================
-- Synthetic fixture only; the whole file rolls back.
--
-- The seed already carries one trainer application (admission …0002, applicant
-- trainer …0003). This file adds a second pending trainer-application admission
-- owned by the same applicant, so the allowed insert has somewhere to land, and
-- keeps admission …0001 (owned by student …0004) as the foreign target.
-- ===========================================================================

begin;

insert into public.admissions (id, applicant_user_id, kind, status, submitted_by)
values ('adadadad-0000-0000-0000-0000000000a1',
        'aaaaaaaa-0000-0000-0000-000000000003', 'trainer_application', 'pending',
        'aaaaaaaa-0000-0000-0000-000000000003');

set local role authenticated;

select set_config('request.jwt.claim.role', 'authenticated', true);

-- The applicant files their own application: allowed.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', true);
insert into public.trainer_applications (admission_id, applicant_name_ciphertext, contact_ciphertext)
values ('adadadad-0000-0000-0000-0000000000a1', '\x00'::bytea, '\x00'::bytea);

-- The same caller against someone else's admission: refused.
do $$
begin
  begin
    insert into public.trainer_applications (admission_id, applicant_name_ciphertext, contact_ciphertext)
    values ('adadadad-0000-0000-0000-000000000001', '\x00'::bytea, '\x00'::bytea);
    raise exception 'A12: an application was filed against another user''s admission';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;

-- A different signed-in account against the trainer's admission: refused.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', true);
do $$
begin
  begin
    insert into public.trainer_applications (admission_id, applicant_name_ciphertext, contact_ciphertext)
    values ('adadadad-0000-0000-0000-0000000000a1', '\x00'::bytea, '\x00'::bytea);
    raise exception 'A12: a third party filed an application against another user''s admission';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;

reset role;

do $$
declare
  v_rows int;
  v_own int;
begin
  select count(*)::int into v_rows from public.trainer_applications;
  select count(*)::int into v_own
    from public.trainer_applications
   where admission_id = 'adadadad-0000-0000-0000-0000000000a1';

  if v_rows <> 2 then
    raise exception 'A12: expected the seeded row plus exactly one accepted insert, found % rows', v_rows;
  end if;
  if v_own <> 1 then
    raise exception 'A12: the applicant''s own application was not recorded';
  end if;

  raise notice 'PASS: trainer applications are bound to the caller''s own admission';
end;
$$;

rollback;
