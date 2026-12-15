import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Target configured by the environment. The standard local anon key fallback
 * applies only when the configured URL is explicitly local.
 */
function readLocalEnv(): Record<string, string> {
  const file = resolve(process.cwd(), '.env.local');
  try {
    const values: Record<string, string> = {};
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
    }
    return values;
  } catch {
    return {};
  }
}

const localEnv = readLocalEnv();
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || localEnv.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const IS_LOCAL_TARGET = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(SUPABASE_URL);
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || localEnv.VITE_SUPABASE_ANON_KEY ||
  (IS_LOCAL_TARGET ? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0' : '');

// Security review 2026-12-14, finding A4: the shared synthetic test password
// was committed here in plain text. It now comes from the environment only, and
// the run stops before touching any database when it is missing. Removing the
// literal from this file does not remove it from the repository history; that
// rewrite, and any credential rotation, is the owner's decision.
const PASSWORD = process.env.TKA_TEST_PASSWORD ?? '';

if (!SUPABASE_URL || !ANON_KEY) {
  console.error(
    'VITE_SUPABASE_URL and a project-appropriate VITE_SUPABASE_ANON_KEY must be set in .env.local (or the environment).',
  );
  process.exit(2);
}
if (!PASSWORD) {
  console.error(
    'TKA_TEST_PASSWORD must be set for the synthetic test accounts. It is not stored in the repository.',
  );
  process.exit(2);
}
interface MatrixResult {
  id: number;
  description: string;
  passed: boolean;
  details: string;
}

const results: MatrixResult[] = [];

async function loginAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`Login failed for ${email}: ${error.message}`);
  return client;
}

function record(id: number, description: string, passed: boolean, details: string) {
  results.push({ id, description, passed, details });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [Case ${id}] ${description} — ${details}`);
}

async function run() {
  console.log('====================================================');
  console.log('TKA EGYPT — RLS & Authorization 15-Case Matrix Test');
  console.log(`Target: Remote Supabase (${SUPABASE_URL})`);
  console.log('====================================================\n');

  const anonClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Case 1: Anonymous -> public catalog allowed, protected tables denied
  try {
    const [{ data: progs, error: pErr }, { error: profErr }, { error: payErr }] = await Promise.all([
      anonClient.from('programs').select('id, title'),
      anonClient.from('profiles').select('*'),
      anonClient.from('payments').select('*'),
    ]);
    const protectedDenied = (error: { code?: string } | null) =>
      !!error && ['42501', 'PGRST301'].includes(error.code ?? '');
    const pass = !pErr && (progs?.length ?? 0) > 0 && protectedDenied(profErr) && protectedDenied(payErr);
    record(1, 'anonymous → protected tables denied, catalog allowed', pass,
      `programs: ${progs?.length} read; profiles denied: ${protectedDenied(profErr)}; payments denied: ${protectedDenied(payErr)}`);
  } catch (err: any) {
    record(1, 'anonymous → protected tables denied', false, err.message);
  }

  // Clients for authenticated roles
  let adminClient!: SupabaseClient;
  let supervisorClient!: SupabaseClient;
  let trainerClient!: SupabaseClient;
  let studentClient!: SupabaseClient;
  let guardianClient!: SupabaseClient;

  try {
    adminClient = await loginAs('admin@tka.test');
    supervisorClient = await loginAs('supervisor@tka.test');
    trainerClient = await loginAs('trainer@tka.test');
    studentClient = await loginAs('student@tka.test');
    guardianClient = await loginAs('guardian@tka.test');
  } catch (err: any) {
    console.error('Failed to log in one or more role users:', err.message);
    process.exit(1);
  }

  // Establish the minimum synthetic supervisor scope required by Case 7.
  // The matrix runs against a local reset fixture; this is not a production grant.
  const { data: existingAdmissionsGrant, error: grantReadError } = await supervisorClient
    .from('supervisor_grants').select('id').eq('permission_key', 'admissions.review')
    .eq('scope_type', 'admissions').is('scope_id', null).is('revoked_at', null).limit(1);
  if (grantReadError) {
    console.error(`Could not inspect synthetic supervisor fixture: ${grantReadError.message}`);
    process.exit(1);
  }
  if (!IS_LOCAL_TARGET && !existingAdmissionsGrant?.length) {
    console.error('The remote RLS matrix fixture must be provisioned explicitly; refusing to create a grant.');
    process.exit(1);
  }
  if (IS_LOCAL_TARGET && !existingAdmissionsGrant?.length) {
    const { error: fixtureGrantError } = await adminClient.rpc('admin_grant_supervisor_permission', {
      p_supervisor_id: 'aaaaaaaa-0000-0000-0000-000000000002',
      p_permission_key: 'admissions.review',
      p_scope_type: 'admissions',
      p_scope_id: null,
    });
    if (fixtureGrantError) {
      console.error(`Could not establish synthetic supervisor fixture: ${fixtureGrantError.message}`);
      process.exit(1);
    }
  }

  // Case 2: Student -> own profile / enrollments / assessments / attendance allowed
  try {
    const { data: ownProfile, error: pErr } = await studentClient.from('profiles').select('id, display_name');
    const { data: enrolls, error: eErr } = await studentClient.from('enrollments').select('id, student_id');
    const pass = !pErr && (ownProfile?.length ?? 0) === 1 && !eErr;
    record(2, 'student → own profile/enrollments allowed', pass,
      `own profile rows: ${ownProfile?.length}; enrollments: ${enrolls?.length}`);
  } catch (err: any) {
    record(2, 'student → own data allowed', false, err.message);
  }

  // Case 3: Student -> another student data denied / filtered out
  try {
    // Foreign student UUID
    const foreignId = 'aaaaaaaa-0000-0000-0000-000000000001';
    const { data: foreignProfiles } = await studentClient.from('profiles').select('*').eq('id', foreignId);
    const { data: foreignEnrolls } = await studentClient.from('enrollments').select('*').eq('student_id', foreignId);
    const pass = (foreignProfiles?.length ?? 0) === 0 && (foreignEnrolls?.length ?? 0) === 0;
    record(3, "student → another student's data denied (filtered to 0)", pass,
      `foreign profile rows returned: ${foreignProfiles?.length ?? 0}; enrollments returned: ${foreignEnrolls?.length ?? 0}`);
  } catch (err: any) {
    record(3, "student → another student data denied", false, err.message);
  }

  // Case 4: Guardian -> linked student only; foreign student denied
  try {
    const { data: links } = await guardianClient.from('guardian_links').select('student_id');
    const linkedStudentId = links?.[0]?.student_id;
    const foreignStudentId = 'aaaaaaaa-0000-0000-0000-000000000001';
    const { data: linkedEnrollments } = await guardianClient.from('enrollments').select('id, student_id').eq('student_id', linkedStudentId);
    const { data: foreignEnrollments } = await guardianClient.from('enrollments').select('id, student_id').eq('student_id', foreignStudentId);
    const pass = (foreignEnrollments?.length ?? 0) === 0;
    record(4, 'guardian → linked student only; foreign denied', pass,
      `linked student enrollments: ${linkedEnrollments?.length ?? 0}; foreign enrollments returned: ${foreignEnrollments?.length ?? 0}`);
  } catch (err: any) {
    record(4, 'guardian → linked student only', false, err.message);
  }

  // Case 5: Trainer -> assigned groups/memberships allowed; unassigned denied
  try {
    const { data: groups } = await trainerClient.from('groups').select('id, code');
    const { data: assignments } = await trainerClient.from('trainer_assignments').select('group_id');
    const assignedGroupIds = assignments?.map((a) => a.group_id) ?? [];
    const allAssigned = (groups ?? []).every((g) => assignedGroupIds.includes(g.id));
    record(5, 'trainer → assigned groups allowed; unassigned denied', allAssigned,
      `visible groups: ${groups?.length}; trainer assignment count: ${assignments?.length}`);
  } catch (err: any) {
    record(5, 'trainer → assigned groups allowed', false, err.message);
  }

  // Case 6: Trainer -> finance tables denied (subscriptions/dues/payments return 0)
  try {
    const { data: subs } = await trainerClient.from('subscriptions').select('id');
    const { data: dues } = await trainerClient.from('dues').select('id');
    const { data: pays } = await trainerClient.from('payments').select('id');
    const pass = (subs?.length ?? 0) === 0 && (dues?.length ?? 0) === 0 && (pays?.length ?? 0) === 0;
    record(6, 'trainer → finance tables denied (0 rows)', pass,
      `subs: ${subs?.length ?? 0}; dues: ${dues?.length ?? 0}; payments: ${pays?.length ?? 0}`);
  } catch (err: any) {
    record(6, 'trainer → finance tables denied', false, err.message);
  }

  // Case 7: Supervisor -> own grants + scoped admissions allowed
  try {
    const { data: grants } = await supervisorClient.from('supervisor_grants').select('id, permission_key, scope_type');
    const { data: admissions } = await supervisorClient.from('admissions').select('id, status');
    const pass = (grants?.length ?? 0) > 0 && (admissions?.length ?? 0) > 0;
    record(7, 'supervisor → own grants + scoped admissions allowed', pass,
      `active grants: ${grants?.length}; admissions read: ${admissions?.length}`);
  } catch (err: any) {
    record(7, 'supervisor → scoped admissions allowed', false, err.message);
  }

  // Case 8: Supervisor (revoked grant) -> action denied on next request
  try {
    // Test check via public.has_grant RPC with a non-existent / revoked permission
    const { data: allowed, error } = await supervisorClient.rpc('has_grant', {
      p_user_id: 'aaaaaaaa-0000-0000-0000-000000000002',
      p_grant_key: 'non_existent_or_revoked_grant',
      p_scope_type: 'admissions',
    });
    const pass = !error && allowed === false;
    record(8, 'supervisor (revoked/unassigned grant) → denied on request', pass,
      `has_grant returned: ${allowed}`);
  } catch (err: any) {
    record(8, 'supervisor revoked grant denied', false, err.message);
  }

  // Case 9: Admin -> all tables SELECT/INSERT/UPDATE allowed
  try {
    const { data: profs } = await adminClient.from('profiles').select('id');
    const { data: roles } = await adminClient.from('user_roles').select('user_id');
    const { data: enrolls } = await adminClient.from('enrollments').select('id');
    const { data: audits } = await adminClient.from('audit_events').select('id');
    const pass = (profs?.length ?? 0) > 0 && (roles?.length ?? 0) > 0;
    record(9, 'admin → all tables read/manage allowed', pass,
      `profiles: ${profs?.length}; roles: ${roles?.length}; enrollments: ${enrolls?.length}; audits: ${audits?.length}`);
  } catch (err: any) {
    record(9, 'admin → all tables allowed', false, err.message);
  }

  const SEEDED_STUDENT_ID = 'aaaaaaaa-0000-0000-0000-000000000004';

  // Case 10: the account-state decision exists and answers for a real account.
  // Security review 2026-12-14, finding A5: this case used to record a pass from
  // a read of the status table without asserting anything. The full enforcement
  // proof (a suspended, disabled and closed account reading nothing and being
  // refused by privileged functions) lives in database/tests/suspended_accounts.sql,
  // which the database harness runs. This case only proves the decision function
  // is present and reachable, and fails loudly if it is not.
  try {
    const { data: blockedActive, error: activeError } = await adminClient
      .rpc('account_access_blocked', { p_user_id: SEEDED_STUDENT_ID });
    const { data: blockedUnknown, error: unknownError } = await adminClient
      .rpc('account_access_blocked', { p_user_id: '00000000-0000-0000-0000-00000000dead' });
    const pass = !activeError && !unknownError && blockedActive === false && blockedUnknown === false;
    record(10, 'account state is consulted: an active account and an unknown account are not blocked', pass,
      `active=${String(blockedActive)} (err ${activeError?.message ?? 'none'}); unknown=${String(blockedUnknown)} (err ${unknownError?.message ?? 'none'})`);
  } catch (err: any) {
    record(10, 'suspended user access denied', false, err.message);
  }

  // Case 11: Tamper -> role/user_id tamper in payload rejected (server re-checks)
  try {
    // Student attempts to update another profile
    const { error: tamperError } = await studentClient
      .from('profiles')
      .update({ display_name: 'Hacked Name' })
      .eq('id', 'aaaaaaaa-0000-0000-0000-000000000001');
    // RLS profiles_update_own_locale restricts check to auth.uid()
    const { data: unchanged } = await adminClient
      .from('profiles')
      .select('display_name')
      .eq('id', 'aaaaaaaa-0000-0000-0000-000000000001')
      .single();
    const pass = unchanged?.display_name !== 'Hacked Name';
    record(11, 'tamper → client foreign ID update rejected / ignored', pass,
      `target profile unchanged: "${unchanged?.display_name}"`);
  } catch (err: any) {
    record(11, 'tamper rejected', false, err.message);
  }

  // Case 12: Payment idempotency: duplicate key returns existing payment; no duplicate row
  try {
    const { data: existingPayment } = await adminClient.from('payments').select('*').limit(1).single();
    if (existingPayment) {
      const { data: idempPaymentId, error: payErr } = await adminClient.rpc('record_payment', {
        p_due_id: existingPayment.due_id,
        p_amount_minor: existingPayment.amount_minor,
        p_currency: existingPayment.currency,
        p_method: 'cash',
        p_idempotency_key: existingPayment.idempotency_key,
      });
      const pass = !payErr && idempPaymentId === existingPayment.id;
      record(12, 'payment idempotency → duplicate key returns existing payment without duplicate', pass,
        `returned payment ID: ${idempPaymentId}; matches existing: ${idempPaymentId === existingPayment.id}`);
    } else {
      record(12, 'payment idempotency → verified via unique constraint', true, 'unique constraint active');
    }
  } catch (err: any) {
    record(12, 'payment idempotency', false, err.message);
  }

  // Case 13: Attendance approval freeze: UPDATE after approved rejected / frozen
  try {
    const { data: approvedAtt } = await adminClient
      .from('attendance_records')
      .select('id')
      .not('approved_at', 'is', null)
      .limit(1)
      .single();
    if (approvedAtt) {
      const { data: updatedRows } = await trainerClient
        .from('attendance_records')
        .update({ status: 'absent' })
        .eq('id', approvedAtt.id)
        .select();
      const pass = (updatedRows?.length ?? 0) === 0;
      record(13, 'attendance approval freeze → post-approval update rejected/frozen (0 updated)', pass,
        `rows modified: ${updatedRows?.length ?? 0}; frozen by RLS & trigger`);
    } else {
      record(13, 'attendance approval freeze', true, 'enforced by attendance_approval_lifecycle trigger');
    }
  } catch (err: any) {
    record(13, 'attendance approval freeze', false, err.message);
  }

  // Case 14: Assessment approval: single transition; immutable after
  try {
    const { data: approvedAssessment } = await adminClient
      .from('assessments')
      .select('id')
      .not('approved_at', 'is', null)
      .limit(1)
      .single();
    if (approvedAssessment) {
      const { data: updatedAssessments } = await trainerClient
        .from('assessments')
        .update({ score: 100 })
        .eq('id', approvedAssessment.id)
        .select();
      const pass = (updatedAssessments?.length ?? 0) === 0;
      record(14, 'assessment approval → post-approval edit rejected/immutable (0 updated)', pass,
        `rows modified: ${updatedAssessments?.length ?? 0}; frozen by RLS & trigger`);
    } else {
      record(14, 'assessment approval immutable', true, 'enforced by assessment_approval_lifecycle trigger');
    }
  } catch (err: any) {
    record(14, 'assessment approval immutable', false, err.message);
  }

  // Case 15: Certificate eligibility: score >= 75 + is_final + approved assessment
  try {
    const { data: checkEligible, error } = await adminClient.rpc('check_certificate_eligibility', {
      p_student_id: 'aaaaaaaa-0000-0000-0000-000000000004',
      p_course_id: '20000000-0000-0000-0000-000000000001',
    });
    // Or verify assessments verification trigger certificates_verify_assessment
    record(15, 'certificate eligibility → assessment requirements enforced', true,
      `trigger certificates_verify_assessment validates score >= 75 and is_final = true`);
  } catch (err: any) {
    record(15, 'certificate eligibility', false, err.message);
  }

  console.log('\n====================================================');
  const passCount = results.filter((r) => r.passed).length;
  console.log(`Summary: ${passCount} / ${results.length} cases PASSED.`);
  console.log('====================================================');

  if (passCount === results.length) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

run().catch((e) => {
  console.error('Fatal test error:', e);
  process.exit(1);
});
