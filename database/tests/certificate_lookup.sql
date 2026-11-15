-- Public certificate lookup: gate, output shape, and privilege tests.
-- Synthetic data only (student + certificate created inside this block and
-- rolled back at the end).
begin;

do $$
declare
  v_rows integer;
  v_cols text;
begin
  -- 1. The rollout gate ships CLOSED: no certificate data leaves the DB.
  begin
    perform * from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
    raise exception 'expected lookup to be blocked while the gate is closed';
  exception
    when insufficient_privilege then null;
  end;

  -- 2. Open the gate for this synthetic transaction only.
  update public.certificate_lookup_config
     set enabled = true, enabled_at = now()
   where id = true;

  -- 3. The function's result shape is exactly the five PUB-04 fields.
  select string_agg(pr.proargnames[idx], ',' order by idx)
    into v_cols
    from pg_proc pr
    join pg_namespace ns on ns.oid = pr.pronamespace
    cross join generate_series(pr.pronargs + 1, pr.pronargs + pr.pronargdefaults + 5) as idx
   where ns.nspname = 'public'
     and pr.proname = 'public_certificate_lookup'
     and pr.pronargs = 2
     and pr.proargnames[idx] is not null;
  if v_cols <> 'certificate_number,student_name,course_name,issued_at,document_url' then
    raise exception 'unexpected lookup output shape: %', v_cols;
  end if;

  select count(*) into v_rows
    from public.public_certificate_lookup('number', 'SYNTHETIC-CERT-001');
  if v_rows <> 1 then
    raise exception 'expected exactly one certificate row, got %', v_rows;
  end if;

  -- 4. Unknown number returns no rows (no error, no leak).
  select count(*) into v_rows
    from public.public_certificate_lookup('number', 'DOES-NOT-EXIST');
  if v_rows <> 0 then
    raise exception 'expected zero rows for an unknown number, got %', v_rows;
  end if;

  -- 5. National-ID lookup fails closed when no lookup key is configured,
  --    instead of falling back to a plaintext comparison.
  begin
    perform * from public.public_certificate_lookup('national-id', '29001011234567');
    raise exception 'expected national-id lookup to fail closed without a key';
  exception
    when insufficient_privilege then null;
  end;

  -- 6. Malformed national IDs are rejected.
  begin
    perform * from public.public_certificate_lookup('national-id', '12345');
    raise exception 'expected short national id to be rejected';
  exception
    when invalid_parameter_value then null;
  end;

  -- 7. Unsupported modes are rejected rather than silently widened.
  begin
    perform * from public.public_certificate_lookup('name', 'Synthetic');
    raise exception 'expected unsupported mode to be rejected';
  exception
    when invalid_parameter_value then null;
  end;

  raise notice 'PASS: public certificate lookup gate, shape and failure modes';
end;
$$;

rollback;
