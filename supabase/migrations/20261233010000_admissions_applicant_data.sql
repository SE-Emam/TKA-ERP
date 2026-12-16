-- Encrypted applicant data for public admissions (bug order 2026-12-16).
--
-- The admissions form collects nine fields and the register kept only the
-- course and the account id, so eight fields were discarded. This migration
-- gives the register the column the schema already reserved for them, plus the
-- key version that sealed them. It adds no plaintext column: the applicant's
-- name, date of birth, country, phones, address, email and national ID live
-- only inside applicant_data_ciphertext.
--
-- Idempotent: every statement is guarded, so running it twice is a no-op.
-- No policy is relaxed here. anon still cannot read admissions; the only write
-- path is the admissions-submit edge function holding the service role.

alter table public.admissions
  add column if not exists applicant_data_key_version smallint;

comment on column public.admissions.applicant_data_ciphertext is
  'AES-256-GCM sealed JSON of the applicant fields. Layout: [format:1][key version:1][iv:12][ciphertext][tag:16]. The key exists only in the edge function environment.';
comment on column public.admissions.applicant_data_key_version is
  'Version of the sealing key in applicant_data_ciphertext. Rotation adds a new version and leaves older rows readable.';

-- A sealed row must name the version that sealed it, and a row with no blob
-- must not claim one. Written as two separate guards so re-running is safe.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'admissions_applicant_data_version_pair'
  ) then
    alter table public.admissions
      add constraint admissions_applicant_data_version_pair
      check (
        (applicant_data_ciphertext is null and applicant_data_key_version is null)
        or (applicant_data_ciphertext is not null and applicant_data_key_version between 1 and 255)
      );
  end if;
end;
$$;

-- Readers: the register is staff-only. Keep anon out of the ciphertext entirely
-- and let the existing authenticated policies stand.
revoke select (applicant_data_ciphertext, applicant_data_key_version)
  on public.admissions from anon;

-- The admin view is a server-side read; the audit table already exists.
do $$
begin
  if not exists (
    select 1 from pg_indexes where indexname = 'admissions_applicant_data_sealed_idx'
  ) then
    create index admissions_applicant_data_sealed_idx
      on public.admissions (created_at desc)
      where applicant_data_ciphertext is not null;
  end if;
end;
$$;
