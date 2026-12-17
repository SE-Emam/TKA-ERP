-- ===========================================================================
-- Only certificates that were actually issued answer the public lookup
-- Phase 0 audit 2026-12-17, decision 11 (approved by the owner at 18:06 Cairo:
-- "شهادات الإصدار الفاشل ما تتحققش").
-- ===========================================================================
-- What the writers establish, read from the code rather than assumed:
--
--   * public.issue_certificate (20261224000000_privileged_action_audit.sql:150)
--     is the only path that creates a certificate row. It inserts issued_at =
--     now() and does not set external_status, so a normally issued certificate
--     carries a date and the column default 'pending'; the later states are
--     'sent' and 'confirmed'. No writer in the repository sets 'failed', but the
--     column allows it, and a row marked failed must not answer as an issued
--     certificate even though it carries a date.
--   * A row with no issued_at is a row that was never issued.
--
-- So the predicate is: issued_at is not null and external_status <> 'failed'.
-- It keeps every certificate the current writer produces (date present, status
-- pending/sent/confirmed) and drops the two cases that are not issued
-- certificates.
--
-- The legacy table is untouched: it has no lifecycle column, and a void legacy
-- serial is represented today by having no row at all. That is a not-found
-- answer, not a cancellation state, and the test says so explicitly.
--
-- Scope: two function bodies. No table, column, grant or policy change;
-- create or replace keeps the existing grants and owner.
-- ===========================================================================

begin;

CREATE OR REPLACE FUNCTION public.certificate_lookup_by_serial(p_serial text)
 RETURNS TABLE(certificate_number text, student_name text, course_name text, issued_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_serial text := upper(regexp_replace(btrim(coalesce(p_serial, '')), '\s', '', 'g'));
  v_value_hash bytea;
  v_attempts integer;
  v_enabled boolean;
  c_max_attempts constant integer := 10;
  c_window constant interval := interval '10 minutes';
begin
  select c.enabled into v_enabled
    from public.certificate_lookup_config c
    where c.id;
  if v_enabled is distinct from true then
    raise exception 'public certificate lookup is not enabled'
      using errcode = '42501';
  end if;

  -- Serial alone (400213) or serial plus MK (400213BT). Nothing else, so a
  -- malformed value is refused before it costs a lookup.
  if v_serial !~ '^[0-9]{4,10}[A-Z]{0,6}$' then
    raise exception 'invalid certificate serial' using errcode = '22023';
  end if;

  v_value_hash := digest('serial:' || v_serial, 'sha256');

  delete from public.certificate_lookup_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_throttle as t
    (value_hash, window_started_at, attempts, last_attempt_at)
  values (v_value_hash, now(), 1, now())
  on conflict (value_hash) do update
     set attempts = case
                      when t.window_started_at <= now() - c_window then 1
                      else t.attempts + 1
                    end,
         window_started_at = case
                               when t.window_started_at <= now() - c_window then now()
                               else t.window_started_at
                             end,
         last_attempt_at = now()
  returning t.attempts into v_attempts;

  if v_attempts > c_max_attempts then
    raise exception 'too many verification attempts for this value; try again later'
      using errcode = '54000';
  end if;

  return query
    select lc.serial,
           lc.printed_name,
           lc.course_name,
           lc.issued_month::timestamptz as issued_at
      from public.legacy_certificates lc
     where lc.serial = v_serial
        or (lc.mk is not null and lc.serial || lc.mk = v_serial)
    union all
    select cert.certificate_number,
           p.display_name,
           co.title,
           cert.issued_at
      from public.certificates cert
      join public.profiles p on p.id = cert.student_id
      join public.courses co on co.id = cert.course_id
     where cert.certificate_number = v_serial
       and cert.certificate_number is not null
       and cert.issued_at is not null
       and cert.external_status <> 'failed'
    -- Positional: see the note in certificate_lookup_by_national_id.
    order by 4 desc nulls last;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.certificate_lookup_by_national_id(p_hmac text)
 RETURNS TABLE(certificate_number text, student_name text, course_name text, issued_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_hmac bytea := decode(p_hmac, 'hex');
  v_value_hash bytea;
  v_attempts integer;
  v_enabled boolean;
  c_max_attempts constant integer := 10;
  c_window constant interval := interval '10 minutes';
begin
  -- Rollout gate. Before this migration the trusted path never read it, so a
  -- national ID could be matched while the public lookup was still closed.
  select c.enabled into v_enabled
    from public.certificate_lookup_config c
    where c.id;
  if v_enabled is distinct from true then
    raise exception 'public certificate lookup is not enabled'
      using errcode = '42501';
  end if;

  if v_hmac is null or octet_length(v_hmac) <> 32 then
    raise exception 'invalid lookup key' using errcode = '22023';
  end if;

  -- Per-value throttle on the HMAC itself, reusing the G1 counter table. The
  -- HMAC is already a keyed digest, so the counter stores a digest of a digest.
  v_value_hash := digest('national-id:' || encode(v_hmac, 'hex'), 'sha256');

  delete from public.certificate_lookup_throttle
   where last_attempt_at < now() - interval '1 day';

  insert into public.certificate_lookup_throttle as t
    (value_hash, window_started_at, attempts, last_attempt_at)
  values (v_value_hash, now(), 1, now())
  on conflict (value_hash) do update
     set attempts = case
                      when t.window_started_at <= now() - c_window then 1
                      else t.attempts + 1
                    end,
         window_started_at = case
                               when t.window_started_at <= now() - c_window then now()
                               else t.window_started_at
                             end,
         last_attempt_at = now()
  returning t.attempts into v_attempts;

  if v_attempts > c_max_attempts then
    raise exception 'too many verification attempts for this value; try again later'
      using errcode = '54000';
  end if;

  return query
    select cert.certificate_number,
           p.display_name,
           co.title,
           cert.issued_at
      from public.student_private_data spd
      join public.certificates cert on cert.student_id = spd.student_id
      join public.profiles p on p.id = cert.student_id
      join public.courses co on co.id = cert.course_id
     where spd.national_id_lookup_hmac = v_hmac
       and cert.certificate_number is not null
       and cert.issued_at is not null
       and cert.external_status <> 'failed'
    union all
    select lc.serial,
           lc.printed_name,
           lc.course_name,
           lc.issued_month::timestamptz
      from public.legacy_certificates lc
     where lc.national_id_hmac = v_hmac
    -- Positional: a UNION output takes its column names from the first branch,
    -- so the fourth column is the issue date in both.
    order by 4 desc nulls last;
end;
$function$
;

commit;
