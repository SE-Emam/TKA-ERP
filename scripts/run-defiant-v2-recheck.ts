import fs from 'node:fs';

const BASE_URL = 'https://reappoint-gray-startle.ngrok-free.dev/v1/chat/completions';
const MODEL = 'defiant-9b:latest';
const API_KEY = 'ollama';

async function queryDefiantChat(prompt: string, systemPrompt?: string): Promise<{ content: string; reasoning?: string }> {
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
      max_tokens: 1500,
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
  };

  const choice = data.choices[0];
  return {
    content: choice.message.content,
    reasoning: choice.message.reasoning,
  };
}

async function runDefiantRecheck() {
  console.log('Sending remediation confirmation to Defiant-9B...');

  const systemPrompt = `You are Defiant-9B, principal database security auditor. You previously reviewed TKA Egypt's backend architecture and issued a [CONDITIONAL] verdict due to a TOCTOU concurrency race in Vector 2 (attendance excuse limit).`;

  const userPrompt = `
We have implemented your exact recommendation for Vector 2:
In "record_attendance" RPC, we added transactional advisory locking before evaluating or modifying excuses:

\`\`\`sql
  if p_status = 'excused' then
    -- Serialize excuse count validation per (group_id, student_id) via transaction advisory lock
    -- to completely eliminate TOCTOU concurrent excuse threshold bypass:
    perform pg_advisory_xact_lock(hashtext('attendance_excuse:' || v_group_id::text || ':' || p_student_id::text));
  end if;
\`\`\`

Now, any concurrent transaction attempting to submit an excuse for the same student in the same group will be serialized. The second transaction will wait until the first commits, observe the newly committed excuse count, and if count >= 3, raise the 'max_excuses_exceeded' exception.

Additionally:
- Vector 1: Immutability triggers + revoked direct table writes [HARDENED]
- Vector 3: National ID / PII partitioned in student_private_data + Edge Function isolation [HARDENED]
- Vector 4: Dues row-level lock "FOR UPDATE" + idempotency key [IMMUNE]

Please evaluate this remediation and provide your updated final production deployment verdict.
`;

  try {
    const result = await queryDefiantChat(userPrompt, systemPrompt);
    console.log('\n--- DEFIANT-9B UPDATED VERDICT ---\n');
    console.log(result.content);

    const updateSection = `\n\n## 4. REMEDIATION REVIEW & UPDATED VERDICT (Defiant-9B)

${result.content}
`;
    fs.appendFileSync('defiant-cyber-report.md', updateSection);
    console.log('\n✅ Updated verdict appended to defiant-cyber-report.md');
  } catch (err) {
    console.error('Failed to run Defiant recheck:', err);
  }
}

runDefiantRecheck();
