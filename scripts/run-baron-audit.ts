import fs from 'node:fs';

const BASE_URL = 'https://reappoint-gray-startle.ngrok-free.dev/api/generate';
const MODEL = 'baron-llama:latest';

async function queryBaron(prompt: string): Promise<string> {
  console.log(`[BaronModel] Sending offensive challenge to ${MODEL}...`);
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

async function runBaronAudit() {
  console.log('================================================================');
  console.log('TKA EGYPT — RED TEAM PENETRATION AUDIT: BARON-LLAMA (Llama-3.1)');
  console.log('================================================================\n');

  const attackStrategyPrompt = `
You are Baron, an elite offensive cyber warfare and red team penetration tester conducting a technical security assessment of an enterprise web system (TKA Egypt).

Analyze these three attack vectors against this PostgreSQL + Supabase backend:

[VECTOR 1: SESSION / TOKEN REPLAY & ROLE TAMPERING]
Scenario: An attacker intercepts a JWT token of an authenticated student user. The attacker modifies the JWT claims or tries to craft requests to /rest/v1/user_roles or directly updates 'profiles.role'.
Defense in place: 
- Supabase JWT role claims are ignored; roles are evaluated dynamically inside PostgreSQL using "user_roles" table with a SECURITY DEFINER helper public.is_admin().
- Direct UPDATE on "profiles" is restricted via column-level grant: only "preferred_locale" is updatable by authenticated users.
- RLS read policies strictly match "student_id = auth.uid()".
Can this vector succeed? Explain why or why not.

[VECTOR 2: SECOND-ORDER IDEMPOTENCY BYPASS]
Scenario: Attacker targets the payment recording RPC "record_payment(p_due_id, p_amount_minor, p_currency, p_method, p_idempotency_key)".
The attacker sends two concurrent requests with slightly modified timestamps or different idempotency keys for the same due_id.
Defense in place:
- The function acquires an explicit row-level lock: "SELECT ... FROM dues WHERE id = p_due_id FOR UPDATE;"
- It immediately checks: "IF EXISTS (SELECT 1 FROM payments WHERE due_id = p_due_id) THEN RAISE EXCEPTION 'due already paid'; END IF;"
- A unique index exists on payments(due_id).
Can the attacker trigger a double-charge or duplicate payment record? Explain the database lock semantics.

[VECTOR 3: RPC EXPLOITATION & INPUT FUZZING]
Scenario: Attacker passes boundary-breaking inputs to "create_manual_due" (e.g. negative amount, SQL special characters in currency, unassigned enrollment_id).
Defense in place:
- Currency is strictly validated: "IF p_currency NOT IN ('EGP','SAR','AED') THEN RAISE EXCEPTION ...".
- Amount is strictly validated: "IF p_amount_minor <= 0 THEN RAISE EXCEPTION ...".
- Enrollment existence is verified.
- Arguments are parameterized typed bind variables.
Can an attacker cause database corruption or inject arbitrary values?

--- DELIVERABLE ---
Provide your technical verdict for each vector (EXPLOITABLE vs IMMUNE) and give your final Red Team Verdict.
`;

  try {
    const report = await queryBaron(attackStrategyPrompt);
    console.log('\n--- BARON RED TEAM VERDICT ---\n');
    console.log(report);
    console.log('\n================================================================');

    fs.writeFileSync('baron-cyber-report.md', report);
    console.log('Report saved to baron-cyber-report.md');
  } catch (err) {
    console.error('Failed to run Baron audit:', err);
  }
}

runBaronAudit();
