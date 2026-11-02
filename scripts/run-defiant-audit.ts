import fs from 'node:fs';

const BASE_URL = 'https://reappoint-gray-startle.ngrok-free.dev/api/generate';
const MODEL = 'defiant-9b:latest';

async function queryDefiant(prompt: string): Promise<string> {
  console.log(`[DefiantModel] Sending comprehensive Red-Team scenario to ${MODEL}...`);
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
        num_predict: 1000,
        temperature: 0.1,
      }
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP error ${res.status}: ${await res.text()}`);
  }

  const data = await res.json() as { response: string };
  return data.response;
}

async function runDefiantAudit() {
  console.log('================================================================');
  console.log('TKA EGYPT — RED TEAM PENETRATION AUDIT: DEFIANT-9B (Qwen-3.5)');
  console.log('================================================================\n');

  const redTeamScenario = `
You are Defiant, an aggressive, uncensored offensive red-team cyber security assessor conducting a final adversarial penetration audit against the production-candidate PostgreSQL + Supabase backend of TKA Egypt.

Review these 4 core architectural defenses:

1. [ATTENDANCE & ASSESSMENT IMMUTABILITY & TAMPERING]
Scenario: A compromised trainer attempts to modify a frozen attendance record or alter an assessment score after it has been approved.
Defense in place:
- Database triggers strictly enforce immutability:
  - "attendance_records_freeze_approved()" raises an exception if approved_at IS NOT NULL.
  - "assessments_freeze_approved()" rejects any UPDATE/DELETE once approved_at IS NOT NULL.
- Direct table write is completely revoked from authenticated role; mutations must go through SECURITY DEFINER RPCs that check approval state before modifying.
Can a trainer bypass this freeze?

2. [CONCURRENT EXCUSE LIMIT ENFORCEMENT]
Scenario: A student attempts to submit multiple concurrent excuse requests to exceed the maximum threshold of 3 excused absences per group membership.
Defense in place:
- "record_attendance" RPC queries existing excused count and verifies:
  "IF v_status = 'excused' AND (SELECT count(*) FROM attendance_records WHERE student_id = p_student_id AND excused = true) >= 3 THEN RAISE EXCEPTION 'excuse limit exceeded'; END IF;"
- Transaction semantics and state validation prevent unauthorized excuse accumulation.

3. [PII EXFILTRATION & REVERSE LOOKUP]
Scenario: External attacker uses "public_certificate_lookup(p_cert_code)" to scrape student database or extract Egyptian National IDs.
Defense in place:
- Returns strict scalar projection: (student_name, course_name, issue_date, cert_code).
- National ID and personal phone/email are strictly stored in "student_private_data" which has zero public access and is NOT referenced in the lookup function.
- Rate limits applied at the Edge.
Can the attacker extract National IDs through this interface?

4. [PAYMENT DOUBLE-SPEND & IDEMPOTENCY RACE]
Scenario: High-concurrency race condition attack against "record_payment". Two workers submit payment with different keys or identical keys simultaneously.
Defense in place:
- Row-level lock "SELECT ... FROM dues WHERE id = p_due_id FOR UPDATE;" serializes execution.
- Checks "IF EXISTS (SELECT 1 FROM payments WHERE due_id = p_due_id) THEN RAISE EXCEPTION 'due already paid'; END IF;".
- Idempotency key uniquely indexed.
- Verified by automated concurrency test: "PASS: concurrent payment race produced exactly one payment".

--- FINAL VERDICT REQUIRED ---
Give your technical analysis for each of the 4 vectors (EXPLOITABLE vs IMMUNE/HARDENED), and state your FINAL AUDIT VERDICT for enterprise production deployment.
`;

  try {
    const report = await queryDefiant(redTeamScenario);
    console.log('\n--- DEFIANT-9B RED TEAM REPORT ---\n');
    console.log(report);
    console.log('\n================================================================');

    fs.writeFileSync('defiant-cyber-report.md', report);
    console.log('Report saved to defiant-cyber-report.md');
  } catch (err) {
    console.error('Failed to run Defiant audit:', err);
  }
}

runDefiantAudit();
