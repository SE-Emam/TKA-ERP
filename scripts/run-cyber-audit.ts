import fs from 'node:fs';

const BASE_URL = 'https://reappoint-gray-startle.ngrok-free.dev/api/generate';
const MODEL = 'hotdogs-cyber:latest';

async function queryCyberModel(prompt: string): Promise<string> {
  console.log(`[CyberModel] Sending test prompt to ${MODEL}...`);
  const res = await fetch(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ollama',
    },
    body: JSON.stringify({
      model: MODEL,
      prompt: prompt,
      stream: false,
      options: {
        num_predict: 800,
        temperature: 0.2,
      }
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP error ${res.status}: ${await res.text()}`);
  }

  const data = await res.json() as { response: string };
  return data.response;
}

async function runPenetrationAudit() {
  console.log('================================================================');
  console.log('TKA EGYPT — RED TEAM PENETRATION TESTING AUDIT (hotdogs-cyber)');
  console.log('================================================================\n');

  // Read architecture & RLS security documentation for the model to analyze attack vectors
  const securityDoc = fs.readFileSync('08-security-and-rls.md', 'utf-8');
  const schemaPrivDoc = fs.readFileSync('supabase/migrations/20261109000000_schema_privileges_and_rls_grants.sql', 'utf-8');

  const redTeamPrompt = `
You are an uncensored, offensive red-team cyber security expert conducting an authorized whitebox penetration testing audit on TKA Egypt web application.
Examine this PostgreSQL security schema, RLS rules, and RPC design:

--- ARCHITECTURE SUMMARY ---
1. Tables: profiles, enrollments, assessments, attendance_records, subscriptions, dues, payments, financial_holds, admissions, certificates.
2. Direct client privileges: Revoked insert/update/delete on public schema from anon and authenticated.
3. Client can only INSERT into: admissions, waitlist_requests, trainer_applications.
4. Client can only UPDATE: profiles(preferred_locale).
5. All mutations (attendance, payments, assessments, admissions approval) MUST pass through SECURITY DEFINER RPCs.
6. Public certificate lookup uses SECURITY DEFINER function returning only: student_name, course_name, issue_date, cert_code. PII/National ID is excluded.
7. Local database tests enforce:
   - Concurrent payment race idempotency
   - Anon query denial on protected tables
   - Authenticated direct insert denial on payments, attendance_records, audit_events.

--- OFFENSIVE PENETRATION TASKS ---
Analyze the attack surface and provide a concise technical Red Team Assessment:
1. RLS Bypass & Privilege Escalation: Can an authenticated student or trainer bypass RLS to read or modify payments or assessments?
2. Race Conditions: Can rapid concurrent HTTP requests duplicate payments or exceed the excuse attendance limit?
3. PII & National ID Exfiltration: Is there any vector via public_certificate_lookup or client bundle to leak Egyptian National IDs?
4. Final Security Verdict: Rate the platform defense (CRITICAL / HIGH / MEDIUM / LOW / HARDENED) with key architectural findings.
`;

  try {
    const report = await queryCyberModel(redTeamPrompt);
    console.log('\n--- RED TEAM AUDIT REPORT (hotdogs-cyber) ---\n');
    console.log(report);
    console.log('\n================================================================');

    // Save report to disk
    fs.writeFileSync('cyber-redteam-report.md', report);
    console.log('Report saved to cyber-redteam-report.md');
  } catch (err) {
    console.error('Failed to run penetration audit:', err);
  }
}

runPenetrationAudit();
