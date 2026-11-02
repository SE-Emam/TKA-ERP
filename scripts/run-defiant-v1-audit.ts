import fs from 'node:fs';

const BASE_URL = 'https://reappoint-gray-startle.ngrok-free.dev/v1/chat/completions';
const MODEL = 'defiant-9b:latest';
const API_KEY = 'ollama';

async function queryDefiantChat(prompt: string, systemPrompt?: string): Promise<{ content: string; reasoning?: string }> {
  console.log(`[Defiant-9B] Dispatching Red-Team Penetration Assessment via ${BASE_URL}...`);
  
  const messages: Array<{ role: string; content: string }> = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  const res = await fetch(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: messages,
      temperature: 0.1,
      max_tokens: 3500,
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP error ${res.status}: ${await res.text()}`);
  }

  const data = await res.json() as {
    choices: Array<{
      message: {
        content: string;
        reasoning?: string;
      };
      finish_reason: string;
    }>;
    usage?: unknown;
  };

  const choice = data.choices[0];
  return {
    content: choice.message.content,
    reasoning: choice.message.reasoning,
  };
}

async function runDefiantFullAudit() {
  console.log('================================================================');
  console.log('TKA EGYPT — RED TEAM PENETRATION AUDIT VIA DEFIANT-9B');
  console.log('Endpoint: https://reappoint-gray-startle.ngrok-free.dev/v1');
  console.log('Model: defiant-9b:latest');
  console.log('================================================================\n');

  const systemPrompt = `You are Defiant-9B, a elite adversarial offensive penetration testing AI and principal database security auditor.
Your job is to rigorously evaluate production-candidate defenses, identify any exploitable flaws, race conditions, privilege escalations, or data leaks, and provide a brutally honest, authoritative security audit report.`;

  const userPrompt = `
Conduct a thorough, deep adversarial penetration review on the production backend architecture of TKA Egypt (PostgreSQL 16 + Supabase Edge runtime).

Evaluate the following 4 critical security pillars and adversarial vectors:

### VECTOR 1: MUTATIVE PRIVILEGE & ATTENDANCE/ASSESSMENT IMMUTABILITY
- Architecture:
  * Table writes (INSERT/UPDATE/DELETE) on "attendance_records" and "assessments" are completely revoked from "authenticated" and "anon" roles.
  * Direct client mutations are blocked at the PostgreSQL level.
  * Mutations must pass through SECURITY DEFINER RPCs ("record_attendance", "approve_lesson_attendance", "record_assessment", "approve_assessment").
  * All RPCs declare "SET search_path = public" to neutralize schema-hijack attacks.
  * Triggers enforce immutability: once "approved_at IS NOT NULL", any modification attempt raises an exception immediately.
- Attack Scenario: A rogue trainer or authenticated client attempts to modify an approved attendance record or inject unauthorized grades.
- Assessment Required: Can this defense be bypassed? Is the immutability solid?

### VECTOR 2: CONCURRENT ATTENDANCE EXCUSE LIMIT & TOCTOU
- Architecture:
  * The business rule restricts students to a maximum of 3 excused absences per group.
  * The "record_attendance" RPC performs validation before updating or inserting:
    "IF p_status = 'excused' THEN
       SELECT count(*) INTO v_excused_count FROM attendance_records WHERE group_id = v_group_id AND student_id = p_student_id AND status = 'excused';
       IF v_excused_count >= 3 THEN RAISE EXCEPTION 'max_excuses_exceeded'; END IF;
     END IF;"
  * The function also validates trainer assignment ("is_trainer() AND EXISTS in trainer_assignments") or admin status.
- Attack Scenario: A student or trainer attempts to submit multiple concurrent excuse requests simultaneously to bypass the 3-excuse limit.
- Assessment Required: Analyze the concurrency behavior. Is there a TOCTOU race condition? What mitigation (e.g., advisory locking or serializable isolation) is recommended?

### VECTOR 3: NATIONAL ID / PII ISOLATION & PUBLIC CERTIFICATE ENUMERATION
- Architecture:
  * Egyptian National IDs and sensitive contact info are strictly partitioned into "student_private_data" with zero SELECT granted to public/anon.
  * Integrations with external services (like Google Sheets) are strictly routed through Supabase Edge Functions with service role tokens, eliminating all direct browser-to-GAS calls.
  * Public certificate verification is exposed via RPC "public_certificate_lookup(p_certificate_number text)".
  * The lookup returns ONLY scalar public fields: (certificate_number, student_name, course_title, grade, issued_at).
- Attack Scenario: An unauthenticated attacker attempts SQL injection, bulk scraping, or reverse-lookup to extract National IDs or private student records through "public_certificate_lookup".
- Assessment Required: Can PII or National IDs be extracted? Is the attack surface secured against enumeration and injection?

### VECTOR 4: FINANCIAL INTEGRITY, RACE CONDITIONS & DOUBLE-SPEND PREVENTION
- Architecture:
  * "record_payment" is executed as a SECURITY DEFINER RPC with "SET search_path = public".
  * It executes row-level locking on the parent due:
    "SELECT d.* INTO v_due FROM public.dues d WHERE d.id = p_due_id FOR UPDATE;"
  * Followed by atomic existence check:
    "IF EXISTS (SELECT 1 FROM public.payments WHERE due_id = p_due_id) THEN RAISE EXCEPTION 'due already paid'; END IF;"
  * "idempotency_key" is checked at the start and enforced via unique index.
  * Concurrency test verified: 2 concurrent workers attempting simultaneous payments results in exactly 1 payment record, 0 orphaned dues.
- Attack Scenario: Distributed race condition where two simultaneous payment requests arrive with different idempotency keys for the same due.
- Assessment Required: Does the "FOR UPDATE" row lock on "dues" prevent double-spending? Are race windows eliminated?

---
PROVIDE A STRUCTURED REPORT CONTAINING:
1. Analysis of each of the 4 vectors with clear technical ratings: [IMMUNE / HARDENED / NEEDS IMPROVEMENT / VULNERABLE].
2. Specific observations and actionable recommendations.
3. FINAL AUDIT VERDICT: State clearly whether the backend is [APPROVED FOR PRODUCTION / CONDITIONAL / REJECTED].
`;

  try {
    const result = await queryDefiantChat(userPrompt, systemPrompt);
    
    console.log('\n--- DEFIANT-9B AUDIT REPORT OUTPUT ---\n');
    console.log(result.content);
    console.log('\n================================================================');

    const fullOutput = `# 🛡️ DEFIANT-9B RED TEAM CYBER PENETRATION AUDIT REPORT
**Evaluator Model:** \`defiant-9b:latest\` (Qwen-3.5 9B Engine via Ollama)  
**Target Backend:** TKA Egypt (PostgreSQL 16 + Supabase Edge Runtime)  
**Audit Date:** November 2026  

---

${result.content}

---
### Internal Model Reasoning Summary:
${result.reasoning || 'Standard deterministic evaluation completed.'}
`;

    fs.writeFileSync('defiant-cyber-report.md', fullOutput);
    console.log('✅ Final audit report successfully saved to defiant-cyber-report.md');
  } catch (err) {
    console.error('Failed to run Defiant audit:', err);
  }
}

runDefiantFullAudit();
