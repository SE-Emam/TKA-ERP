// HTTP handler for the placement test, with its collaborators injected.
//
// Same shape as the contact intake: the browser calls one function, the function
// validates, and everything that touches the network or Deno is passed in, so
// the unit tests can drive the whole flow without a running function.
//
// The rules that matter:
//   * The answer key never leaves the server: only toServedItem() goes out.
//   * Position is held here, not by the browser, so a question cannot be
//     revisited and a reload resumes the same item with the clock still running.
//   * A late answer is a wrong answer, and a timeout is recorded as unanswered.
//   * The certificate code is minted only when a level was actually achieved.
import { findItem, toServedItem, type Band, type Pool } from './bank.ts';
import {
  ANSWER_GRACE_SECONDS,
  ITEMS_SERVED,
  SECONDS_PER_ITEM,
  STAGE_ONE_SIZE,
  TOTAL_SECONDS,
  ageBandFor,
  bandEstimate,
  computeResult,
  poolForAge,
  seedFrom,
  stageOneIds,
  stageTwoPlan,
  type AnswerRecord,
  type PlacementResult,
} from './engine.ts';
import { normalizeAttemptId, normalizeCertificateCode, validateAnswer, validateStart } from './payload.ts';

export interface AttemptState {
  id: string;
  status: 'in_progress' | 'completed';
  pool: Pool;
  ageBand: string;
  escalated: boolean;
  plan: string[];
  position: number;
  /** Epoch milliseconds when the attempt started, for the overall cap. */
  startedAt: number;
  answers: AnswerRecord[];
  result: PlacementResult | null;
  certificateCode: string | null;
}

export interface CertificateRecord {
  code: string;
  name: string;
  level: Band;
  issuedAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface NewAttempt {
  name: string;
  phone: string;
  email: string;
  age: number;
  ageBand: string;
  pool: Pool;
  locale: 'ar' | 'en';
  plan: string[];
  sourceHash: string | null;
}

export interface PlacementDeps {
  configured: boolean;
  /** Tests started from one address inside the window. */
  maxPerSource: number;
  now: () => number;
  newCertificateCode: () => string;
  createAttempt: (row: NewAttempt) => Promise<AttemptState>;
  getAttempt: (id: string) => Promise<AttemptState | null>;
  saveProgress: (id: string, patch: { plan: string[]; position: number; escalated: boolean }) => Promise<void>;
  saveAnswer: (
    id: string,
    position: number,
    record: AnswerRecord,
    chosen: number | null,
    elapsedMs: number,
  ) => Promise<void>;
  completeAttempt: (id: string, result: PlacementResult, certificateCode: string | null) => Promise<void>;
  readCertificate: (code: string) => Promise<CertificateRecord | null>;
  recordSource: (hash: string) => Promise<number>;
  notify: (payload: { attemptId: string; achieved: string; ageBand: string; locale: string }) => Promise<void>;
  log: (stage: string) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function refuse(status: number, error: string): Response {
  return json({ error }, status);
}

export function createPlacementHandler(deps: PlacementDeps) {
  /** What the browser sees of the item at `position`. */
  function serve(attempt: AttemptState) {
    const id = attempt.plan[attempt.position];
    const item = id ? findItem(id) : undefined;
    if (!item) return null;
    return {
      position: attempt.position,
      total: ITEMS_SERVED,
      seconds: SECONDS_PER_ITEM[attempt.pool],
      item: toServedItem(item),
    };
  }

  async function finish(attempt: AttemptState): Promise<Response> {
    const result = computeResult(attempt.answers);
    const certificateCode = result.certificateEligible ? deps.newCertificateCode() : null;
    await deps.completeAttempt(attempt.id, result, certificateCode);
    await deps.notify({
      attemptId: attempt.id,
      achieved: result.achieved,
      ageBand: attempt.ageBand,
      locale: 'ar',
    });
    return json(
      { done: true, result, certificate_code: certificateCode, escalated: attempt.escalated },
      200,
    );
  }

  async function start(body: Record<string, unknown>, sourceHash: string | null): Promise<Response> {
    const checked = validateStart(body);
    if (!checked.ok) return refuse(checked.status, checked.error);

    if (sourceHash) {
      let hits = 0;
      try {
        hits = await deps.recordSource(sourceHash);
      } catch {
        // A counter that cannot be read must not hand out unlimited tests, but it
        // must not lock the academy out either: fall through to the limit check.
        deps.log('throttle:unavailable');
        return refuse(503, 'service unavailable');
      }
      if (hits > deps.maxPerSource) return refuse(429, 'too many attempts');
    }

    const ageBand = ageBandFor(checked.input.age);
    if (!ageBand) return refuse(400, 'invalid request');
    const pool = poolForAge(checked.input.age);
    const seed = seedFrom(`${Date.now()}-${checked.input.email}-${checked.input.age}`);

    let attempt: AttemptState;
    try {
      attempt = await deps.createAttempt({
        name: checked.input.name,
        phone: checked.input.phone,
        email: checked.input.email,
        age: checked.input.age,
        ageBand: ageBand.id,
        pool,
        locale: checked.input.locale,
        plan: stageOneIds(pool, seed),
        sourceHash,
      });
    } catch {
      deps.log('attempt:create-failed');
      return refuse(503, 'service unavailable');
    }

    const first = serve(attempt);
    if (!first) return refuse(503, 'service unavailable');
    return json({ attempt_id: attempt.id, ...first }, 200);
  }

  async function answer(body: Record<string, unknown>): Promise<Response> {
    const checked = validateAnswer(body);
    if (!checked.ok) return refuse(checked.status, checked.error);
    const input = checked.input;

    const attempt = await deps.getAttempt(input.attemptId);
    if (!attempt) return refuse(404, 'not found');
    if (attempt.status !== 'in_progress') {
      if (!attempt.result) return refuse(409, 'already finished');
      return json(
        {
          done: true,
          result: attempt.result,
          certificate_code: attempt.certificateCode,
          escalated: attempt.escalated,
        },
        200,
      );
    }
    // One item at a time, in order: a replayed or out-of-order answer is refused
    // rather than scored, so no answer can be changed after the fact.
    if (input.position !== attempt.position) return refuse(409, 'position mismatch');
    if (attempt.plan[input.position] !== input.itemId) return refuse(409, 'position mismatch');

    const item = findItem(input.itemId);
    if (!item) return refuse(409, 'position mismatch');

    const limitMs = SECONDS_PER_ITEM[attempt.pool] * 1000;
    const onTime = input.elapsedMs <= limitMs + ANSWER_GRACE_SECONDS * 1000;
    const correct = input.chosen !== null && onTime && input.chosen === item.correct;

    const record: AnswerRecord = { itemId: item.id, band: item.band, section: item.section, correct };
    await deps.saveAnswer(attempt.id, input.position, record, input.chosen, Math.round(input.elapsedMs));
    attempt.answers.push(record);

    const nextPosition = input.position + 1;
    const overCap = deps.now() - attempt.startedAt > TOTAL_SECONDS * 1000;

    // End of the first stage: the second stage is chosen from the evidence.
    if (attempt.plan.length === STAGE_ONE_SIZE && nextPosition === STAGE_ONE_SIZE) {
      const stageOne = attempt.answers.map((entry) => ({ band: entry.band, correct: entry.correct }));
      const target = bandEstimate(stageOne);
      const stageTwo = stageTwoPlan(attempt.pool, target, stageOne, seedFrom(attempt.id));
      const plan = [...attempt.plan, ...stageTwo.ids];
      attempt.plan = plan;
      attempt.escalated = stageTwo.escalated;
      attempt.position = nextPosition;
      await deps.saveProgress(attempt.id, { plan, position: nextPosition, escalated: stageTwo.escalated });
      const next = serve(attempt);
      if (!next) return refuse(503, 'service unavailable');
      return json(next, 200);
    }

    if (nextPosition >= attempt.plan.length || nextPosition >= ITEMS_SERVED || overCap) {
      attempt.position = nextPosition;
      return finish(attempt);
    }

    attempt.position = nextPosition;
    await deps.saveProgress(attempt.id, { plan: attempt.plan, position: nextPosition, escalated: attempt.escalated });
    const next = serve(attempt);
    if (!next) return refuse(503, 'service unavailable');
    return json(next, 200);
  }

  async function result(body: Record<string, unknown>): Promise<Response> {
    const id = normalizeAttemptId(body.attempt_id);
    if (!id) return refuse(400, 'invalid request');
    const attempt = await deps.getAttempt(id);
    if (!attempt) return refuse(404, 'not found');
    if (attempt.status !== 'completed' || !attempt.result) return refuse(409, 'not finished');
    return json(
      {
        done: true,
        result: attempt.result,
        certificate_code: attempt.certificateCode,
        escalated: attempt.escalated,
      },
      200,
    );
  }

  async function certificate(body: Record<string, unknown>): Promise<Response> {
    const code = normalizeCertificateCode(body.code);
    if (!code) return refuse(400, 'invalid request');
    const record = await deps.readCertificate(code);
    if (!record || record.revoked) return json({ valid: false }, 200);
    return json(
      {
        valid: true,
        code: record.code,
        name: record.name,
        level: record.level,
        issued_at: record.issuedAt,
        expires_at: record.expiresAt,
      },
      200,
    );
  }

  return async function handle(req: Request, sourceHash: string | null): Promise<Response> {
    if (req.method !== 'POST') return refuse(405, 'method not allowed');
    if (!deps.configured) return refuse(503, 'service unavailable');

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return refuse(400, 'invalid request');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return refuse(400, 'invalid request');
    const record = body as Record<string, unknown>;

    try {
      switch (record.action) {
        case 'start':
          return await start(record, sourceHash);
        case 'answer':
          return await answer(record);
        case 'result':
          return await result(record);
        case 'certificate':
          return await certificate(record);
        default:
          return refuse(400, 'invalid request');
      }
    } catch {
      deps.log('handler:unexpected');
      return refuse(503, 'service unavailable');
    }
  };
}
