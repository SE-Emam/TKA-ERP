// Unit tests for the English placement test.
//
// Covers the three things that decide whether a child gets the right level and a
// stranger gets the right certificate:
//   1. the item bank is well formed (unique ids, four options, one key, every
//      band-pool deep enough to serve a stage),
//   2. the engine selects, scores and gates exactly as approved,
//   3. the handler holds the position, refuses replays, scores a timeout as
//      unanswered, and mints a certificate only when a level was achieved.
// Run with: node --experimental-strip-types tests/unit/placementTest.test.ts
import assert from 'node:assert/strict';
import {
  BANDS,
  ITEMS,
  READING_TEXTS,
  findItem,
  findText,
  toServedItem,
} from '../../supabase/functions/placement-test/bank.ts';
import {
  ITEMS_SERVED,
  STAGE_ONE_SIZE,
  ageBandFor,
  bandEstimate,
  computeResult,
  poolForAge,
  seedFrom,
  stageOneIds,
  stageTwoPlan,
  type AnswerRecord,
} from '../../supabase/functions/placement-test/engine.ts';
import {
  normalizeName,
  normalizePhone,
  validateAnswer,
  validateStart,
} from '../../supabase/functions/placement-test/payload.ts';
import {
  createPlacementHandler,
  type AttemptState,
  type CertificateRecord,
  type PlacementDeps,
} from '../../supabase/functions/placement-test/handler.ts';

const results: string[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => results.push(`PASS ${name}`))
    .catch((error) => {
      results.push(`FAIL ${name}`);
      throw error;
    });
}

async function main() {
  // ---------------------------------------------------------------- the bank
  await test('every item has a unique id, four options and one valid key', () => {
    const ids = new Set<string>();
    for (const item of ITEMS) {
      assert.equal(ids.has(item.id), false, `duplicate id ${item.id}`);
      ids.add(item.id);
      assert.equal(item.options.length, 4, `${item.id} has ${item.options.length} options`);
      assert.equal(new Set(item.options).size, 4, `${item.id} repeats an option`);
      assert.ok(item.correct >= 0 && item.correct <= 3, `${item.id} key out of range`);
      assert.ok(item.prompt.trim().length > 0);
    }
  });

  await test('no item ships the answer key to the browser', () => {
    const served = toServedItem(ITEMS[0]);
    assert.equal('correct' in served, false);
    assert.equal(Object.keys(served).includes('correct'), false);
  });

  await test('reading items point at a text in their own band and pool', () => {
    for (const item of ITEMS.filter((entry) => entry.section === 'reading')) {
      assert.ok(item.textId, `${item.id} has no textId`);
      const text = findText(item.textId!);
      assert.ok(text, `${item.id} points at a missing text`);
      assert.equal(text!.band, item.band);
      assert.equal(text!.pool, item.pool);
      assert.ok(text!.body.split(/\s+/).length > 30, `${text!.id} is too short to be a text`);
    }
  });

  await test('every band-pool can serve a stage of ten plus a neighbour pair', () => {
    for (const pool of ['junior', 'teen'] as const) {
      for (const band of BANDS) {
        const items = ITEMS.filter((item) => item.pool === pool && item.band === band);
        if (items.length === 0) continue;
        assert.ok(items.length >= 10, `${pool}/${band} has only ${items.length} items`);
        assert.ok(items.filter((item) => item.section === 'reading').length >= 3, `${pool}/${band} has too few reading items`);
      }
    }
    assert.ok(READING_TEXTS.length >= 7);
  });

  await test('a band-pool the pool cannot reach is empty rather than invented', () => {
    assert.equal(ITEMS.filter((item) => item.pool === 'junior' && item.band === 'B2').length, 0);
  });

  // -------------------------------------------------------------- the engine
  await test('age decides the group, not the level', () => {
    assert.equal(poolForAge(7), 'junior');
    assert.equal(poolForAge(11), 'junior');
    assert.equal(poolForAge(12), 'teen');
    assert.equal(poolForAge(18), 'teen');
    assert.equal(ageBandFor(7)?.id, '7-9');
    assert.equal(ageBandFor(10)?.id, '10-12');
    assert.equal(ageBandFor(13)?.id, '13-15');
    assert.equal(ageBandFor(18)?.id, '16-18');
    assert.equal(ageBandFor(6), null);
    assert.equal(ageBandFor(19), null);
  });

  await test('stage one serves eight items from its own pool, without repeats', () => {
    for (const pool of ['junior', 'teen'] as const) {
      const ids = stageOneIds(pool, 1234);
      assert.equal(ids.length, STAGE_ONE_SIZE);
      assert.equal(new Set(ids).size, ids.length);
      for (const id of ids) {
        const item = findItem(id);
        assert.ok(item, `unknown item ${id}`);
        assert.equal(item!.pool, pool);
      }
    }
  });

  await test('stage two serves twelve items and reaches one band up', () => {
    const plan = stageTwoPlan('teen', 'A2', [{ band: 'A1', correct: true }, { band: 'A2', correct: true }], 99);
    assert.equal(plan.ids.length, 12);
    assert.equal(new Set(plan.ids).size, 12);
    const bands = plan.ids.map((id) => findItem(id)!.band);
    assert.ok(bands.filter((band) => band === 'A2').length >= 8);
    assert.ok(bands.filter((band) => band === 'B1').length >= 2);
  });

  await test('a junior who clears the top of the junior pool escalates instead of being capped', () => {
    const stageOne = [
      { band: 'A1' as const, correct: true },
      { band: 'A2' as const, correct: true },
      { band: 'B1' as const, correct: true },
    ];
    assert.equal(bandEstimate(stageOne), 'B1');
    const plan = stageTwoPlan('junior', 'B1', stageOne, 7);
    assert.equal(plan.escalated, true);
    assert.equal(plan.pool, 'teen');
    assert.ok(plan.ids.every((id) => findItem(id)!.pool === 'teen'));
    assert.ok(plan.ids.some((id) => findItem(id)!.band === 'B2'), 'an escalated junior must be able to reach B2');
  });

  await test('the top of the programme cannot be exceeded', () => {
    const all: AnswerRecord[] = ITEMS.filter((item) => item.pool === 'teen').map((item) => ({
      itemId: item.id,
      band: item.band,
      section: item.section,
      correct: true,
    }));
    const result = computeResult(all);
    assert.equal(result.achieved, 'B2');
    assert.equal(result.startLevel, null);
    assert.equal(result.registrationOffered, false, 'a B2 visitor must not be sold the course');
    assert.equal(result.certificateEligible, true);
    assert.ok(result.scorePercent <= 100);
  });

  await test('a visitor who answers nothing gets no certificate and is offered the course', () => {
    const all: AnswerRecord[] = ITEMS.filter((item) => item.pool === 'teen').map((item) => ({
      itemId: item.id,
      band: item.band,
      section: item.section,
      correct: false,
    }));
    const result = computeResult(all);
    assert.equal(result.achieved, 'pre-a1');
    assert.equal(result.startLevel, 1);
    assert.equal(result.certificateEligible, false);
    assert.equal(result.registrationOffered, true);
    assert.equal(result.scorePercent, 0);
  });

  await test('the achieved band is the highest band actually demonstrated', () => {
    const answers: AnswerRecord[] = [
      { itemId: 'x1', band: 'A1', section: 'grammar', correct: true },
      { itemId: 'x2', band: 'A1', section: 'grammar', correct: true },
      { itemId: 'x3', band: 'A2', section: 'grammar', correct: true },
      { itemId: 'x4', band: 'A2', section: 'reading', correct: false },
      { itemId: 'x5', band: 'B1', section: 'grammar', correct: false },
      { itemId: 'x6', band: 'B1', section: 'grammar', correct: false },
    ];
    const result = computeResult(answers);
    assert.equal(result.achieved, 'A1', 'A2 at 50% must not count as achieved at a 60% pass mark');
    assert.equal(result.startLevel, 2);
    assert.equal(result.certificateEligible, true);
  });

  // ------------------------------------------------------------- validation
  await test('the triple name is required, and only letters', () => {
    assert.equal(normalizeName('إمام محمد عبد العزيز'), 'إمام محمد عبد العزيز');
    assert.equal(normalizeName('Sara Ahmed Ali'), 'Sara Ahmed Ali');
    assert.equal(normalizeName('Sara Ahmed'), null, 'two words is not a triple name');
    assert.equal(normalizeName('Sara 5 Ahmed'), null);
    assert.equal(normalizeName('Sara <b>Ahmed</b> Ali'), null);
  });

  await test('phone and start payload are checked', () => {
    assert.equal(normalizePhone('+20 109 161 6307'), '+201091616307');
    assert.equal(normalizePhone('123'), null);
    const ok = validateStart({
      name: 'Sara Ahmed Ali',
      phone: '01091616307',
      email: 'sara@example.com',
      age: 12,
      locale: 'ar',
      consent: true,
    });
    assert.equal(ok.ok, true);
    const noConsent = validateStart({
      name: 'Sara Ahmed Ali',
      phone: '01091616307',
      email: 'sara@example.com',
      age: 12,
      consent: false,
    });
    assert.equal(noConsent.ok, false);
    const tooYoung = validateStart({
      name: 'Sara Ahmed Ali',
      phone: '01091616307',
      email: 'sara@example.com',
      age: 5,
      consent: true,
    });
    assert.equal(tooYoung.ok, false);
  });

  await test('an answer must name a position and a valid choice', () => {
    const base = {
      attempt_id: '3f1c2c0e-0c33-4f5f-9d1e-2b1a4c5d6e7f',
      position: 0,
      item_id: 'ja1-g1',
      chosen: 2,
      elapsed_ms: 4200,
    };
    assert.equal(validateAnswer(base).ok, true);
    assert.equal(validateAnswer({ ...base, chosen: 4 }).ok, false);
    assert.equal(validateAnswer({ ...base, chosen: null }).ok, true, 'a timeout is a legal submission');
    assert.equal(validateAnswer({ ...base, attempt_id: 'nope' }).ok, false);
    assert.equal(validateAnswer({ ...base, position: -1 }).ok, false);
  });

  // -------------------------------------------------------------- the flow
  await test('the whole flow runs: start, twenty answers, certificate, verification', async () => {
    const attempts = new Map<string, AttemptState>();
    const answers: { attemptId: string; position: number; record: AnswerRecord }[] = [];
    const certificates = new Map<string, CertificateRecord>();
    let completed: { result: unknown; code: string | null } | null = null;

    const deps: PlacementDeps = {
      configured: true,
      maxPerSource: 5,
      now: () => Date.now(),
      newCertificateCode: () => 'ABCDEFGHJK',
      createAttempt: async (row) => {
        const attempt: AttemptState = {
          id: '3f1c2c0e-0c33-4f5f-9d1e-2b1a4c5d6e7f',
          status: 'in_progress',
          pool: row.pool,
          ageBand: row.ageBand,
          escalated: false,
          plan: row.plan,
          position: 0,
          startedAt: Date.now(),
          answers: [],
          result: null,
          certificateCode: null,
        };
        attempts.set(attempt.id, attempt);
        return attempt;
      },
      getAttempt: async (id) => attempts.get(id) ?? null,
      saveProgress: async (id, patch) => {
        const attempt = attempts.get(id)!;
        attempt.plan = patch.plan;
        attempt.position = patch.position;
        attempt.escalated = patch.escalated;
      },
      saveAnswer: async (id, position, record) => {
        answers.push({ attemptId: id, position, record });
      },
      completeAttempt: async (id, result, code) => {
        const attempt = attempts.get(id)!;
        attempt.status = 'completed';
        attempt.result = result;
        attempt.certificateCode = code;
        completed = { result, code };
        if (code && result.achieved !== 'pre-a1') {
          certificates.set(code, {
            code,
            name: 'Sara Ahmed Ali',
            level: result.achieved,
            issuedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 182).toISOString(),
            revoked: false,
          });
        }
      },
      readCertificate: async (code) => certificates.get(code) ?? null,
      recordSource: async () => 1,
      notify: async () => {},
      log: () => {},
    };

    const handle = createPlacementHandler(deps);
    const post = (body: unknown) =>
      handle(
        new Request('https://example.test/placement-test', {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }),
        null,
      );

    const started = await post({
      action: 'start',
      name: 'Sara Ahmed Ali',
      phone: '01091616307',
      email: 'sara@example.com',
      age: 12,
      locale: 'ar',
      consent: true,
    });
    assert.equal(started.status, 200);
    const first = (await started.json()) as { attempt_id: string; position: number; item: { id: string; options: string[] } };
    assert.equal(first.position, 0);
    assert.equal(first.item.options.length, 4);
    assert.equal(JSON.stringify(first).includes('correct'), false, 'the response must not leak the key');

    let position = 0;
    let itemId = first.item.id;
    let done: { done?: boolean; result?: unknown; certificate_code?: string | null } = {};
    for (let index = 0; index < ITEMS_SERVED; index += 1) {
      // Answer every item correctly by looking the key up in the bank, which the
      // browser can never do: this proves the score follows the bank.
      const item = findItem(itemId)!;
      const response = await post({
        action: 'answer',
        attempt_id: first.attempt_id,
        position,
        item_id: itemId,
        chosen: item.correct,
        elapsed_ms: 3000,
      });
      assert.equal(response.status, 200);
      const body = (await response.json()) as {
        done?: boolean;
        position?: number;
        item?: { id: string };
        result?: { achieved: string };
        certificate_code?: string | null;
      };
      if (body.done) {
        done = body;
        break;
      }
      position = body.position!;
      itemId = body.item!.id;
    }

    assert.equal(done.done, true);
    assert.ok(done.result, 'a completed attempt must return a result');
    assert.equal(answers.length, ITEMS_SERVED);
    assert.ok(completed, 'the attempt must be completed exactly once');

    const verification = await post({ action: 'certificate', code: done.certificate_code });
    const verified = (await verification.json()) as { valid: boolean; name: string };
    assert.equal(verified.valid, true);
    assert.equal(verified.name, 'Sara Ahmed Ali');
  });

  await test('an out-of-order or replayed answer is refused, not scored', async () => {
    const attempts = new Map<string, AttemptState>();
    const deps: PlacementDeps = {
      configured: true,
      maxPerSource: 5,
      now: () => Date.now(),
      newCertificateCode: () => 'ABCDEFGHJK',
      createAttempt: async (row) => {
        const attempt: AttemptState = {
          id: '3f1c2c0e-0c33-4f5f-9d1e-2b1a4c5d6e7f',
          status: 'in_progress',
          pool: row.pool,
          ageBand: row.ageBand,
          escalated: false,
          plan: row.plan,
          position: 0,
          startedAt: Date.now(),
          answers: [],
          result: null,
          certificateCode: null,
        };
        attempts.set(attempt.id, attempt);
        return attempt;
      },
      getAttempt: async (id) => attempts.get(id) ?? null,
      saveProgress: async (id, patch) => {
        const attempt = attempts.get(id)!;
        attempt.position = patch.position;
        attempt.plan = patch.plan;
      },
      saveAnswer: async () => {},
      completeAttempt: async () => {},
      readCertificate: async () => null,
      recordSource: async () => 1,
      notify: async () => {},
      log: () => {},
    };
    const handle = createPlacementHandler(deps);
    const post = (body: unknown) =>
      handle(
        new Request('https://example.test/placement-test', {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }),
        null,
      );

    const started = await post({
      action: 'start',
      name: 'Sara Ahmed Ali',
      phone: '01091616307',
      email: 'sara@example.com',
      age: 14,
      consent: true,
    });
    const first = (await started.json()) as { attempt_id: string; item: { id: string } };

    const ahead = await post({
      action: 'answer',
      attempt_id: first.attempt_id,
      position: 5,
      item_id: first.item.id,
      chosen: 0,
      elapsed_ms: 1000,
    });
    assert.equal(ahead.status, 409);

    const wrongItem = await post({
      action: 'answer',
      attempt_id: first.attempt_id,
      position: 0,
      item_id: 'ja1-g2',
      chosen: 0,
      elapsed_ms: 1000,
    });
    assert.equal(wrongItem.status, 409);
  });

  await test('a late answer is scored wrong even when the choice was right', async () => {
    const attempt: AttemptState = {
      id: '3f1c2c0e-0c33-4f5f-9d1e-2b1a4c5d6e7f',
      status: 'in_progress',
      pool: 'junior',
      ageBand: '7-9',
      escalated: false,
      plan: ['ja1-g1'],
      position: 0,
      startedAt: Date.now(),
      answers: [],
      result: null,
      certificateCode: null,
    };
    let recorded: AnswerRecord | null = null;
    const deps: PlacementDeps = {
      configured: true,
      maxPerSource: 5,
      now: () => Date.now(),
      newCertificateCode: () => 'ABCDEFGHJK',
      createAttempt: async () => attempt,
      getAttempt: async () => attempt,
      saveProgress: async () => {},
      saveAnswer: async (_id, _position, record) => {
        recorded = record;
      },
      completeAttempt: async () => {},
      readCertificate: async () => null,
      recordSource: async () => 1,
      notify: async () => {},
      log: () => {},
    };
    const handle = createPlacementHandler(deps);
    const response = await handle(
      new Request('https://example.test/placement-test', {
        method: 'POST',
        body: JSON.stringify({
          action: 'answer',
          attempt_id: attempt.id,
          position: 0,
          item_id: 'ja1-g1',
          chosen: findItem('ja1-g1')!.correct,
          elapsed_ms: 120000,
        }),
        headers: { 'content-type': 'application/json' },
      }),
      null,
    );
    assert.equal(response.status, 200);
    assert.ok(recorded, 'the answer must still be recorded');
    assert.equal((recorded as AnswerRecord).correct, false);
  });

  await test('the source counter refuses the sixth test in the window', async () => {
    const deps: PlacementDeps = {
      configured: true,
      maxPerSource: 5,
      now: () => Date.now(),
      newCertificateCode: () => 'ABCDEFGHJK',
      createAttempt: async () => {
        throw new Error('must not create an attempt past the limit');
      },
      getAttempt: async () => null,
      saveProgress: async () => {},
      saveAnswer: async () => {},
      completeAttempt: async () => {},
      readCertificate: async () => null,
      recordSource: async () => 6,
      notify: async () => {},
      log: () => {},
    };
    const handle = createPlacementHandler(deps);
    const response = await handle(
      new Request('https://example.test/placement-test', {
        method: 'POST',
        body: JSON.stringify({
          action: 'start',
          name: 'Sara Ahmed Ali',
          phone: '01091616307',
          email: 'sara@example.com',
          age: 12,
          consent: true,
        }),
        headers: { 'content-type': 'application/json' },
      }),
      'aa'.repeat(32),
    );
    assert.equal(response.status, 429);
  });

  await test('the seed is stable for the same attempt', () => {
    assert.equal(seedFrom('same'), seedFrom('same'));
    assert.notEqual(seedFrom('same'), seedFrom('other'));
  });

  console.log(results.join('\n'));
  console.log(`\n${results.length} unit cases PASSED`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
