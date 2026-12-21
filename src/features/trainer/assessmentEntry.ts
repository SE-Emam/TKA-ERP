/**
 * Score entry for a trainer's assessment card.
 *
 * The card used to open with 18 / 36 / 32 already typed in, which summed to
 * 86/100 and a green "meets the certificate criteria" verdict before a student
 * was chosen or anything was saved (QA defect D-T1). Nothing here invents a
 * value: a component stays empty until the trainer types it, and a total exists
 * only once all three components carry a score.
 */

/**
 * Pass mark for the academy certificate, as stated in the product documents
 * (01-product-brief.md:57, 02-user-stories.md:209, D-38, 07-domain-data-model.md:61).
 * It lives here as one named constant instead of a literal repeated across the
 * card; the number itself is an owner policy question, not a UI choice.
 */
export const CERTIFICATE_THRESHOLD = 75;

export const COMPONENT_MAXIMA = { attendance: 20, practical: 40, exam: 40 } as const;

export type ComponentKey = keyof typeof COMPONENT_MAXIMA;

export interface AssessmentDraft {
  attendance: string;
  practical: string;
  exam: string;
}

export const EMPTY_ASSESSMENT_DRAFT: AssessmentDraft = {
  attendance: '',
  practical: '',
  exam: '',
};

export interface AssessmentSummary {
  /** True only when every component carries a score. */
  complete: boolean;
  /** Sum of the components, or null while the draft is incomplete. */
  total: number | null;
  /** Threshold verdict, or null while there is no complete score to judge. */
  qualifiesForCertificate: boolean | null;
}

/**
 * Keeps a typed component inside its own maximum and leaves an empty field
 * empty. A non-numeric entry clears the field rather than becoming 0, so a
 * stray character never reads as a score of zero.
 */
export function readComponentScore(raw: string, max: number): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits === '') return '';
  const value = Number(digits);
  if (!Number.isFinite(value)) return '';
  return String(Math.min(max, value));
}

export function summarizeAssessmentDraft(draft: AssessmentDraft): AssessmentSummary {
  const raw = [draft.attendance, draft.practical, draft.exam];
  const complete = raw.every((value) => value.trim() !== '' && Number.isFinite(Number(value)));
  if (!complete) {
    return { complete: false, total: null, qualifiesForCertificate: null };
  }
  const total = Number(draft.attendance) + Number(draft.practical) + Number(draft.exam);
  return { complete: true, total, qualifiesForCertificate: total >= CERTIFICATE_THRESHOLD };
}

export function componentScoresFromDraft(draft: AssessmentDraft) {
  return {
    attendance: Number(draft.attendance),
    practical: Number(draft.practical),
    exam: Number(draft.exam),
  };
}

/**
 * The threshold sentences are translated by their exact Arabic text, and that
 * text carries the number: "... (الدرجة ≥ 75%)". Rewriting the key would break
 * the dictionary lookup for every language, so the key stays exactly as written
 * and the number that reaches the screen is taken from CERTIFICATE_THRESHOLD.
 * The sentence can then never disagree with the rule the code enforces, and a
 * future threshold change needs no dictionary edit. THRESHOLD_TOKEN is the
 * literal the keys carry, kept in one place so the coupling is visible.
 */
export const THRESHOLD_TOKEN = '75%';

export function renderThresholdCopy(sentence: string, threshold: number = CERTIFICATE_THRESHOLD): string {
  return sentence.split(THRESHOLD_TOKEN).join(`${threshold}%`);
}
