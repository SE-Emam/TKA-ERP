// The placement engine: age bands, item selection, scoring and the two gates.
//
// Pure functions only, free of Deno and network APIs, so the unit tests exercise
// the whole rule set directly.
//
// The shape of the test (owner-approved 2026-12-18):
//   * 20 items, served one at a time, never revisited.
//   * Stage 1 is a fixed ladder across the pool's bands. Stage 2 is the band the
//     first stage points at, plus two items from the next band up, so the result
//     can still move after a bad start.
//   * Age decides the group and the reading load, never the level.
//   * The certificate appears only when a level was actually achieved, and the
//     course registration only when the result says the course is still needed.
import {
  BANDS,
  ITEMS,
  type Band,
  type PlacementItem,
  type Pool,
  type Section,
  findItem,
} from './bank.ts';

export const MIN_AGE = 7;
export const MAX_AGE = 18;

/** Age bands by proximity: three years each, the same shape the academy uses. */
export interface AgeBand {
  id: string;
  min: number;
  max: number;
  labelAr: string;
  labelEn: string;
}

export const AGE_BANDS: readonly AgeBand[] = [
  { id: '7-9', min: 7, max: 9, labelAr: '٧–٩ سنوات', labelEn: '7-9 years' },
  { id: '10-12', min: 10, max: 12, labelAr: '١٠–١٢ سنة', labelEn: '10-12 years' },
  { id: '13-15', min: 13, max: 15, labelAr: '١٣–١٥ سنة', labelEn: '13-15 years' },
  { id: '16-18', min: 16, max: 18, labelAr: '١٦–١٨ سنة', labelEn: '16-18 years' },
];

export function ageBandFor(age: number): AgeBand | null {
  return AGE_BANDS.find((band) => age >= band.min && age <= band.max) ?? null;
}

/** The pool follows the reading load, not the level: 7-11 junior, 12-18 teen. */
export function poolForAge(age: number): Pool {
  return age <= 11 ? 'junior' : 'teen';
}

/** Seconds allowed for one item, and the hard cap for the whole test. */
export const SECONDS_PER_ITEM: Record<Pool, number> = { junior: 45, teen: 60 };
export const TOTAL_SECONDS = 20 * 60;
/** A late submission is accepted this far past the limit, then counted as a timeout. */
export const ANSWER_GRACE_SECONDS = 3;

export const ITEMS_SERVED = 20;
export const STAGE_ONE_SIZE = 8;
/** A band is achieved at this share of the band's own items. */
export const PASS_MARK = 0.6;
/** Fewer served items than this in a band is not evidence about that band. */
export const MIN_ITEMS_PER_BAND = 2;

export type AchievedBand = Band | 'pre-a1';

export interface PlacementResult {
  /** Weighted score across everything served, 0-100, one decimal. */
  scorePercent: number;
  /** Highest band actually demonstrated. */
  achieved: AchievedBand;
  /** Where the student would start: 1-4, or null when the programme is behind them. */
  startLevel: 1 | 2 | 3 | 4 | null;
  /** The certificate is offered only when a level was achieved. */
  certificateEligible: boolean;
  /** Course registration is offered only when the course is still needed. */
  registrationOffered: boolean;
  components: { section: Section; correct: number; served: number; percent: number }[];
  bands: { band: Band; correct: number; served: number; percent: number; achieved: boolean }[];
}

const BAND_WEIGHT: Record<Band, number> = { A1: 1, A2: 2, B1: 3, B2: 4 };

/** A small stable hash so two visitors do not see the same items in the same order. */
export function seedFrom(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 100000;
  }
  return hash;
}

function rotate<T>(list: readonly T[], offset: number): T[] {
  if (list.length === 0) return [];
  const start = offset % list.length;
  return [...list.slice(start), ...list.slice(0, start)];
}

/** The bands this pool can evidence, lowest first. */
export function poolBands(pool: Pool): Band[] {
  const bands = BANDS.filter((band) => ITEMS.some((item) => item.pool === pool && item.band === band));
  return [...bands];
}

function pick(band: Band, pool: Pool, count: number, seed: number): string[] {
  const inBand = ITEMS.filter((item) => item.pool === pool && item.band === band);
  // Discrete items first: a reading text costs the visitor more attention than a
  // single sentence, so the ladder opens with the cheap evidence.
  const discrete = rotate(inBand.filter((item) => item.section !== 'reading'), seed);
  const reading = rotate(inBand.filter((item) => item.section === 'reading'), seed);
  return [...discrete, ...reading].slice(0, count).map((item) => item.id);
}

/**
 * Stage 1: a short ladder across the pool's own bands. The junior pool has three
 * bands, so it spends its eight items on three of them; the teen pool has four
 * and takes two from each.
 */
export function stageOneIds(pool: Pool, seed: number): string[] {
  const bands = poolBands(pool);
  const perBand: Record<string, number> = pool === 'junior' ? { A1: 3, A2: 3, B1: 2 } : { A1: 2, A2: 2, B1: 2, B2: 2 };
  const ids: string[] = [];
  for (const band of bands) {
    ids.push(...pick(band, pool, perBand[band] ?? 2, seed + BANDS.indexOf(band)));
  }
  return ids;
}

/**
 * The band the first stage points at: the highest band where at least half of
 * the items were answered correctly. A visitor who answers everything correctly
 * lands on the top band of their pool, which is how a strong junior escalates.
 */
export function bandEstimate(stageOne: { band: Band; correct: boolean }[]): Band {
  let target: Band = 'A1';
  for (const band of BANDS) {
    const inBand = stageOne.filter((answer) => answer.band === band);
    if (inBand.length === 0) continue;
    const correct = inBand.filter((answer) => answer.correct).length;
    if (correct / inBand.length >= 0.5) target = band;
  }
  return target;
}

export interface StageTwoPlan {
  pool: Pool;
  target: Band;
  ids: string[];
  /** True when a junior cleared the top of the junior pool and moved up. */
  escalated: boolean;
}

/**
 * Stage 2: the whole target band (so the result can be trusted for that band)
 * plus two items from the band above, so a visitor who starts well can still
 * climb. A junior who clears B1 moves into the teen pool instead of hitting a
 * ceiling, which is what keeps the level independent of age.
 */
export function stageTwoPlan(pool: Pool, target: Band, stageOne: { band: Band; correct: boolean }[], seed: number): StageTwoPlan {
  const juniorBands = poolBands('junior');
  const topJunior = juniorBands[juniorBands.length - 1];
  const clearedTop =
    pool === 'junior' &&
    topJunior === target &&
    stageOne.filter((answer) => answer.band === topJunior).every((answer) => answer.correct) &&
    stageOne.some((answer) => answer.band === topJunior);

  const workPool: Pool = clearedTop ? 'teen' : pool;
  const workTarget: Band = clearedTop ? (target === 'B2' ? 'B2' : 'B1') : target;
  const index = BANDS.indexOf(workTarget);
  const above = BANDS[index + 1];
  const below = index > 0 ? BANDS[index - 1] : undefined;

  const ids = pick(workTarget, workPool, 10, seed);
  const neighbour = above ?? below;
  if (neighbour) {
    ids.push(...pick(neighbour, workPool, 2, seed + 7));
  }
  return { pool: workPool, target: workTarget, ids: ids.slice(0, 12), escalated: clearedTop };
}

export interface AnswerRecord {
  itemId: string;
  band: Band;
  section: Section;
  correct: boolean;
}

function percent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;
}

/**
 * The result. A band counts as achieved when at least two of its items were
 * served and at least PASS_MARK of them were correct; the highest such band is
 * the level demonstrated.
 */
export function computeResult(answers: AnswerRecord[]): PlacementResult {
  const bands = BANDS.map((band) => {
    const inBand = answers.filter((answer) => answer.band === band);
    const correct = inBand.filter((answer) => answer.correct).length;
    const served = inBand.length;
    const share = served === 0 ? 0 : correct / served;
    return {
      band,
      correct,
      served,
      percent: percent(correct, served),
      achieved: served >= MIN_ITEMS_PER_BAND && share >= PASS_MARK,
    };
  });

  const achieved = [...bands].reverse().find((row) => row.achieved)?.band ?? 'pre-a1';

  let weightedCorrect = 0;
  let weightedServed = 0;
  for (const answer of answers) {
    const weight = BAND_WEIGHT[answer.band];
    weightedServed += weight;
    if (answer.correct) weightedCorrect += weight;
  }

  const sections: Section[] = ['grammar', 'vocabulary', 'reading'];
  const components = sections.map((section) => {
    const inSection = answers.filter((answer) => answer.section === section);
    const correct = inSection.filter((answer) => answer.correct).length;
    return { section, correct, served: inSection.length, percent: percent(correct, inSection.length) };
  });

  const startLevel: PlacementResult['startLevel'] =
    achieved === 'pre-a1' ? 1 : achieved === 'A1' ? 2 : achieved === 'A2' ? 3 : achieved === 'B1' ? 4 : null;

  return {
    scorePercent: percent(weightedCorrect, weightedServed),
    achieved,
    startLevel,
    certificateEligible: achieved !== 'pre-a1',
    // B2 is the top of the programme: a visitor who already demonstrates it is
    // not sold a course they do not need.
    registrationOffered: achieved !== 'B2',
    components,
    bands,
  };
}

/** The item a plan entry refers to, with its band and section for scoring. */
export function planItem(id: string): PlacementItem | undefined {
  return findItem(id);
}
