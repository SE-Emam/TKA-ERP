import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconAcademicBadge } from '../student/icons';
import {
  CERTIFICATE_THRESHOLD,
  V1_COMPONENTS,
  emptyScaleDraft,
  readComponentScore,
  renderThresholdCopy,
  scaleScoresFromDraft,
  summarizeScaleDraft,
  type ScaleComponent,
  type ScaleDraft,
} from './assessmentEntry';

interface EnrolledStudentItem {
  enrollment_id: string;
  student_id: string;
  student_name: string;
  course_id: string;
  course_title: string;
  group_code: string;
}

interface AssessmentRecord {
  id: string;
  enrollment_id: string;
  score: number;
  component_scores: {
    attendance?: number;
    practical?: number;
    exam?: number;
  };
  is_final: boolean;
  approved_at: string | null;
  approved_by: string | null;
  created_at: string;
  enrollment?: {
    course?: { title: string } | null;
  } | null;
}

export function TrainerAssessmentManager() {
  const { user } = useAuth();
  const { t, locale } = useLocale();

  const [students, setStudents] = useState<EnrolledStudentItem[]>([]);
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>('');
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const confirmModal = useModalTrap(showConfirmModal, () => setShowConfirmModal(false));

  // Form score states. The card opens empty on purpose (QA defect D-T1): a
  // prefilled 18/36/32 summed to 86/100 and a passing verdict before any
  // student was chosen and before anything was saved. A total exists only once
  // every component carries a score the trainer typed.
  // The scale is read from the database (public.evaluation_scale()) rather than
  // hardcoded: the owner approved a five-component scale on 2026-12-24, and the
  // weights are policy. The v1 three components are only a fallback for the
  // moment before the scale loads.
  const [components, setComponents] = useState<ScaleComponent[]>(V1_COMPONENTS);
  const [draft, setDraft] = useState<ScaleDraft>(() => emptyScaleDraft(V1_COMPONENTS));
  const [isFinal, setIsFinal] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  const summary = summarizeScaleDraft(draft, components);
  const canSubmit = Boolean(selectedEnrollmentId) && summary.complete;
  // Threshold sentences keep their dictionary key and take their number from
  // CERTIFICATE_THRESHOLD, so the copy and the rule cannot drift apart.
  const thresholdCopy = (sentence: string) => renderThresholdCopy(sentence);

  async function loadData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);
    try {
      // The scale first: without it the card cannot know what to ask for.
      const { data: scaleRows, error: scaleError } = await supabase.rpc('evaluation_scale');
      if (!scaleError && Array.isArray(scaleRows) && scaleRows.length > 0) {
        const loaded: ScaleComponent[] = scaleRows.map((row: any) => ({
          component_key: row.component_key,
          weight: Number(row.weight),
          label_en: row.label_en,
          label_ar: row.label_ar,
        }));
        setComponents(loaded);
        setDraft((current) => {
          const next = emptyScaleDraft(loaded);
          for (const key of Object.keys(next)) {
            if (current[key] !== undefined) next[key] = current[key];
          }
          return next;
        });
      }

      // 1. Fetch trainer assignments
      const { data: assignments, error: assErr } = await supabase
        .from('trainer_assignments')
        .select('group_id, group:groups(id, code, course_id, course:courses(id, title))')
        .eq('trainer_id', user.id);

      if (assErr) throw assErr;

      const groupIds = (assignments ?? []).map((a) => a.group_id);
      const groupMap = new Map((assignments ?? []).map((a: any) => [a.group_id, a.group]));

      // 2. Fetch memberships for these groups
      let studentList: EnrolledStudentItem[] = [];
      if (groupIds.length > 0) {
        const { data: memberships, error: memErr } = await supabase
          .from('group_memberships')
          .select('id, group_id, enrollment_id, enrollment:enrollments(id, student_id, course_id, course:courses(id, title))')
          .in('group_id', groupIds)
          .is('ended_at', null);

        if (memErr) throw memErr;

        const studentIds = (memberships ?? []).map((m: any) => m.enrollment?.student_id).filter(Boolean);
        const { data: profs } = await supabase.from('profiles').select('id, display_name').in('id', studentIds);
        const profMap = new Map((profs ?? []).map((p) => [p.id, p.display_name]));

        studentList = (memberships ?? []).map((m: any) => {
          const grp = groupMap.get(m.group_id);
          return {
            enrollment_id: m.enrollment?.id || m.enrollment_id,
            student_id: m.enrollment?.student_id,
            student_name: profMap.get(m.enrollment?.student_id) || m.enrollment?.student_id?.slice(0, 8) || 'Student',
            course_id: m.enrollment?.course_id || grp?.course_id,
            course_title: m.enrollment?.course?.title || grp?.course?.title || 'Course',
            group_code: grp?.code || 'Group',
          };
        });
      }

      setStudents(studentList);
      if (studentList.length > 0 && !selectedEnrollmentId) {
        setSelectedEnrollmentId(studentList[0].enrollment_id);
      }

      // 3. Fetch past assessments by this trainer
      const { data: pastAssessments, error: asErr } = await supabase
        .from('assessments')
        .select('id, enrollment_id, score, component_scores, is_final, approved_at, approved_by, created_at, enrollment:enrollments!assessments_enrollment_id_fkey(course:courses(title))')
        .eq('trainer_id', user.id)
        .order('created_at', { ascending: false });

      if (asErr) throw asErr;
      const mappedAssessments: AssessmentRecord[] = (pastAssessments ?? []).map((a: any) => ({
        ...a,
        enrollment: Array.isArray(a.enrollment) ? a.enrollment[0] : a.enrollment,
      }));
      setAssessments(mappedAssessments);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [user]);

  async function handleSaveAssessment(approve: boolean) {
    if (!supabase || !selectedEnrollmentId || summary.total === null) return;
    setSubmitting(true);
    setToastNotice(null);

    const totalScore = summary.total;
    const componentScores = scaleScoresFromDraft(draft, components);

    try {
      const { data, error: rpcErr } = await supabase.rpc('record_assessment', {
        p_enrollment_id: selectedEnrollmentId,
        p_score: totalScore,
        p_component_scores: componentScores,
        p_is_final: isFinal,
        p_approve: approve,
        p_notes: notes.trim() || null,
      });

      if (rpcErr) throw rpcErr;

      setToastNotice({
        kind: 'success',
        message: approve
          ? locale === 'ar'
            ? `تم اعتماد وقفل التقييم النهائي بنجاح بمجموع (${totalScore}/100). السجل مقفل الآن ومحمي من التعديل.`
            : `Final assessment approved and locked (${totalScore}/100). Immutable record.`
          : locale === 'ar'
            ? `تم حفظ مسودة التقييم بنجاح بمجموع (${totalScore}/100).`
            : `Draft assessment saved (${totalScore}/100).`,
      });

      setShowConfirmModal(false);
      await loadData();
    } catch (e: any) {
      setToastNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشل حفظ التقييم.' : 'Failed to record assessment.'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      {/* Toast Notification */}
      {toastNotice && (
        <div
          role={toastNotice.kind === 'error' ? 'alert' : 'status'}
          style={{
            padding: '14px 18px',
            borderRadius: 8,
            background: toastNotice.kind === 'error' ? '#fdf2f2' : '#f3faf7',
            border: `1px solid ${toastNotice.kind === 'error' ? '#f8b4b4' : '#84e1bc'}`,
            color: toastNotice.kind === 'error' ? 'var(--danger)' : 'var(--success)',
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{toastNotice.message}</span>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 16, color: 'inherit' }}
            aria-label={t('إغلاق')}
          >
            ×
          </button>
        </div>
      )}

      {error && <StatusPanel kind="error" message={error} />}

      {/* Assessment Entry Card */}
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('رصد واعتماد التقييمات الأكاديمية')}</p>
        <h3 style={{ margin: '0 0 10px' }}>{t('رصد نتائج مكونات التقييم والاعتماد الرسمي')}</h3>
        <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 13 }}>
          {thresholdCopy(
            t(
              'يقوم المدرب برصد درجات مكونات التقييم المعتمدة (الالتزام 20، السلوك 15، المهام 25، الاختبار 15، المشروع 25). الاعتماد النهائي يغلق إمكانية التعديل، وعتبة 75% تؤهل الطالب لطلب الشهادة.',
            ),
          )}
        </p>

        {!loading && students.length === 0 ? (
          /* A trainer with no assigned students has nothing to record; the card
             states that instead of showing a score form that cannot be used. */
          <StatusPanel
            kind="empty"
            message={t('لا يوجد طلاب مسندون إلى مجموعاتك حالياً، لذلك لا توجد درجات لرصدها.')}
          />
        ) : (
        <div style={{ display: 'grid', gap: 16, maxWidth: 640 }}>
          {/* Student selection */}
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
            <span>{t('اختر الطالب والمجموعة:')}</span>
            <select
              value={selectedEnrollmentId}
              onChange={(e) => setSelectedEnrollmentId(e.target.value)}
              disabled={loading || submitting}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 13 }}
            >
              {students.length === 0 ? (
                <option value="">{t('لا يوجد طلاب متاحون في مجموعاتك')}</option>
              ) : (
                students.map((s) => (
                  <option key={s.enrollment_id} value={s.enrollment_id}>
                    {s.student_name} — {s.course_title} ({s.group_code})
                  </option>
                ))
              )}
            </select>
          </label>

          {/* Component scores, one field per component of the active scale. The
              maximum is the component weight, so the card can never ask for a
              score the scale does not allow. */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {components.map((component) => (
              <label
                key={component.component_key}
                style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}
              >
                <span>
                  {(locale === 'ar' ? component.label_ar : component.label_en)} ({t('من')} {component.weight}):
                </span>
                <input
                  type="number"
                  min={0}
                  max={component.weight}
                  value={draft[component.component_key] ?? ''}
                  onChange={(e) =>
                    setDraft((current) => ({
                      ...current,
                      [component.component_key]: readComponentScore(e.target.value, component.weight),
                    }))
                  }
                  disabled={submitting}
                  style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 13 }}
                />
              </label>
            ))}
          </div>

          {/* Computed Score & Eligibility Banner. Absent until every component
              carries a score, so no total and no verdict can be shown for a
              student who has not been assessed (QA defect D-T1). */}
          {summary.complete && summary.total !== null ? (
            <div
              style={{
                padding: '14px 18px',
                borderRadius: 8,
                background: summary.qualifiesForCertificate ? 'var(--success-bg)' : 'var(--warn-bg)',
                border: `1px solid ${summary.qualifiesForCertificate ? 'rgba(5, 150, 105, 0.25)' : 'rgba(217, 119, 6, 0.25)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t('المجموع النهائي المحسوب:')}</div>
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: 800,
                    color: summary.qualifiesForCertificate ? 'var(--success)' : 'var(--warn)',
                  }}
                >
                  {summary.total} / 100
                </div>
              </div>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: summary.qualifiesForCertificate ? 'var(--success)' : 'var(--warn)',
                }}
              >
                {summary.qualifiesForCertificate
                  ? thresholdCopy(t('مستوفٍ لمعايير الشهادة الأكاديمية (الدرجة ≥ 75%)'))
                  : thresholdCopy(t('أقل من عتبة الاجتياز للشهادة (75%)'))}
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
              {t('أدخل درجات كل مكونات التقييم لعرض المجموع النهائي وحكم الاجتياز.')}
            </p>
          )}

          {/* Options */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isFinal}
                onChange={(e) => setIsFinal(e.target.checked)}
                disabled={submitting}
              />
              <span>{t('تقييم نهائي للمستوى (Final Assessment)')}</span>
            </label>
          </div>

          {/* Notes */}
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
            <span>{t('ملاحظات خاصة (سرية للمدرب والإدارة):')}</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={submitting}
              rows={2}
              placeholder={t('ملاحظات الأداء والتقدم الأكاديمي…')}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 13 }}
            />
          </label>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            <button
              type="button"
              className="button button-light"
              onClick={() => handleSaveAssessment(false)}
              disabled={submitting || !canSubmit}
              style={{ minHeight: 38, fontSize: 13 }}
            >
              {submitting ? t('جارٍ الحفظ…') : t('حفظ كمسودة')}
            </button>
            <button
              type="button"
              className="button button-blue"
              onClick={() => setShowConfirmModal(true)}
              disabled={submitting || !canSubmit}
              style={{ minHeight: 38, fontSize: 13, fontWeight: 700 }}
            >
              {t('اعتماد التقييم النهائي')}
            </button>
          </div>
        </div>
        )}
      </article>

      {/* Previous Recorded Assessments Table */}
      <div className="admin-table-card">
        <div className="admin-table-toolbar">
          <strong>{t('سجل التقييمات المرصودة من قبلك')}</strong>{' '}
          <span>{assessments.length} {t('تقييمات')}</span>
        </div>
        <div className="admin-table-scroll" role="region" aria-label={t('سجل التقييمات')} tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t('الكورس')}</th>
                <th>{t('المجموع')}</th>
                <th>{t('تفصيل الدرجات (لكل مكوّن / وزنه)')}</th>
                <th>{t('نوع التقييم')}</th>
                <th>{t('حالة الاعتماد')}</th>
                <th>{t('تاريخ الرصد')}</th>
              </tr>
            </thead>
            <tbody>
              {assessments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-empty-cell">
                    <span className="table-empty-icon" aria-hidden="true">
                      <IconAcademicBadge width={36} height={36} style={{ color: 'var(--muted)' }} />
                    </span>
                    <p className="table-empty-title">{t('لم تقم برصد أي تقييمات حتى الآن')}</p>
                  </td>
                </tr>
              ) : (
                assessments.map((a) => {
                  const isApproved = !!a.approved_at;
                  return (
                    <tr key={a.id}>
                      <td><strong>{a.enrollment?.course?.title || t('كورس معتمد')}</strong></td>
                      <td>
                        <strong style={{ color: a.score >= CERTIFICATE_THRESHOLD ? 'var(--success)' : '#b45309' }}>
                          {a.score} / 100
                        </strong>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {Object.keys(a.component_scores ?? {}).length === 0
                          ? '—'
                          : Object.entries(a.component_scores ?? {})
                              .map(([key, value]) => {
                                const component = components.find((c) => c.component_key === key);
                                return component ? `${value} / ${component.weight}` : `${value}`;
                              })
                              .join(' · ')}
                      </td>
                      <td>{a.is_final ? t('نهائي') : t('مرحلي')}</td>
                      <td>
                        {isApproved ? (
                          <span style={{ color: 'var(--success)', fontWeight: 700, fontSize: 12 }}>
                            {t('معتمد ومقفل')}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                            {t('مسودة قيد المراجعة')}
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {a.created_at ? new Date(a.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Critical Confirmation Dialog for Final Assessment Approval */}
      {showConfirmModal && (
        <div
          ref={confirmModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('تأكيد اعتماد التقييم النهائي')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
            }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: 18, color: 'var(--danger)' }}>
              {t('تأكيد اعتماد التقييم النهائي')}
            </h3>
            <div
              style={{
                background: '#fdf2f2',
                border: '1px solid #f8b4b4',
                color: 'var(--danger)',
                padding: '12px 16px',
                borderRadius: 8,
                fontSize: 13,
                lineHeight: 1.5,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              {thresholdCopy(t('الاعتماد نهائي وسيغلق إمكانية التعديل، والدرجة ≥ 75% تؤهل الطالب للشهادة.'))}
            </div>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--ink)' }}>
              {t('الدرجة الإجمالية التي سيتم اعتمادها:')} <strong>{summary.total} / 100</strong>
              <br />
              {summary.qualifiesForCertificate
                ? t('هذه الدرجة تؤهل الطالب للحصول على الشهادة المعتمدة.')
                : thresholdCopy(t('هذه الدرجة لا تستوفي عتبة الاجتياز (75%).'))}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="button button-light"
                onClick={() => setShowConfirmModal(false)}
                disabled={submitting}
              >
                {t('إلغاء وتراجع')}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => handleSaveAssessment(true)}
                disabled={submitting}
                style={{ background: 'var(--danger)', color: '#fff', border: 'none', fontWeight: 700 }}
              >
                {submitting ? t('جارٍ الاعتماد…') : t('تأكيد الاعتماد النهائي')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
