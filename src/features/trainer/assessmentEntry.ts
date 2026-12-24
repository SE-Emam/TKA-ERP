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

/* ---------------------------------------------------------------------------
 * The scale itself comes from the database (public.evaluation_scale()), because
 * the owner approved a five-component scale on 2026-12-24 and the weights are a
 * policy, not a screen constant. The three-component helpers above stay for the
 * historical v1 scale, so nothing that read them changes meaning.
 * ------------------------------------------------------------------------- */

export interface ScaleComponent {
  component_key: string;
  weight: number;
  label_en: string;
  label_ar: string;
}

/** The v1 scale, used only when no scale could be read. */
export const V1_COMPONENTS: ScaleComponent[] = [
  { component_key: 'attendance', weight: 20, label_en: 'Attendance and participation', label_ar: 'الحضور والمشاركة' },
  { component_key: 'practical', weight: 40, label_en: 'Practical work', label_ar: 'العمل العملي' },
  { component_key: 'exam', weight: 40, label_en: 'Exam', label_ar: 'الاختبار' },
];

export type ScaleDraft = Record<string, string>;

export function emptyScaleDraft(components: ScaleComponent[]): ScaleDraft {
  return Object.fromEntries(components.map((c) => [c.component_key, '']));
}

export function summarizeScaleDraft(draft: ScaleDraft, components: ScaleComponent[]): AssessmentSummary {
  if (components.length === 0) return { complete: false, total: null, qualifiesForCertificate: null };

  const complete = components.every((c) => {
    const value = draft[c.component_key];
    return value !== undefined && value.trim() !== '' && Number.isFinite(Number(value));
  });
  if (!complete) return { complete: false, total: null, qualifiesForCertificate: null };

  const total = components.reduce((sum, c) => sum + Number(draft[c.component_key]), 0);
  return { complete: true, total, qualifiesForCertificate: total >= CERTIFICATE_THRESHOLD };
}

export function scaleScoresFromDraft(draft: ScaleDraft, components: ScaleComponent[]): Record<string, number> {
  return Object.fromEntries(components.map((c) => [c.component_key, Number(draft[c.component_key] || 0)]));
}

/** True when a component total is the scale total, so a draft cannot be saved short. */
export function scaleTotal(components: ScaleComponent[]): number {
  return components.reduce((sum, c) => sum + Number(c.weight), 0);
}
