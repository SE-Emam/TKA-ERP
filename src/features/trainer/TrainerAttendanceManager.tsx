import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconUsers } from '../student/icons';

interface LessonItem {
  id: string;
  starts_at: string;
  ended_at: string | null;
  status: string;
  group_id: string;
  group?: {
    id: string;
    code: string;
    level_name: string;
    course?: { title: string } | null;
  } | null;
}

interface StudentAttendanceRow {
  student_id: string;
  membership_id: string;
  display_name: string;
  status: 'present' | 'absent' | 'excused' | null;
  excuse_reason: string;
  excuse_count_in_group: number;
  approved_at: string | null;
  approved_by: string | null;
  attendance_id?: string;
}

export function TrainerAttendanceManager() {
  const { user } = useAuth();
  const { t, locale } = useLocale();

  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [students, setStudents] = useState<StudentAttendanceRow[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [showConfirmApproval, setShowConfirmApproval] = useState(false);
  const [approvingLesson, setApprovingLesson] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const approvalModal = useModalTrap(showConfirmApproval, () => setShowConfirmApproval(false));

  // 1. Fetch trainer's lessons
  useEffect(() => {
    if (!supabase || !user) return;
    let cancelled = false;

    async function fetchLessons() {
      setLoadingLessons(true);
      setError(null);
      try {
        if (!supabase || !user) return;
        const { data: assignments, error: assErr } = await supabase
          .from('trainer_assignments')
          .select('group_id')
          .eq('trainer_id', user.id);

        if (assErr) throw assErr;

        let lessonQuery = supabase
          .from('lessons')
          .select('id, starts_at, ended_at, status, group_id, group:groups(id, code, level_name, course:courses(title))')
          .order('starts_at', { ascending: false });

        const groupIds = (assignments ?? []).map((a) => a.group_id);
        if (groupIds.length > 0) {
          lessonQuery = lessonQuery.in('group_id', groupIds);
        }

        const { data: lData, error: lErr } = await lessonQuery;
        if (cancelled) return;
        if (lErr) throw lErr;

        const formattedLessons: LessonItem[] = (lData ?? []).map((l: any) => ({
          id: l.id,
          starts_at: l.starts_at,
          ended_at: l.ended_at,
          status: l.status,
          group_id: l.group_id,
          group: Array.isArray(l.group) ? l.group[0] : l.group,
        }));

        setLessons(formattedLessons);
        if (formattedLessons.length > 0) {
          setSelectedLessonId(formattedLessons[0].id);
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || String(err));
      } finally {
        if (!cancelled) setLoadingLessons(false);
      }
    }

    fetchLessons();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // 2. Fetch group members, current attendance records, and past excuse counts
  useEffect(() => {
    if (!supabase || !selectedLessonId) return;
    let cancelled = false;

    async function fetchAttendance() {
      setLoadingStudents(true);
      setToastNotice(null);
      try {
        if (!supabase) return;
        const currentLesson = lessons.find((l) => l.id === selectedLessonId);
        if (!currentLesson) return;

        const { data: members, error: memErr } = await supabase
          .from('group_memberships')
          .select('id, student_id, ended_at')
          .eq('group_id', currentLesson.group_id)
          .is('ended_at', null);

        if (memErr) throw memErr;

        const studentIds = (members ?? []).map((m) => m.student_id);
        if (studentIds.length === 0) {
          if (!cancelled) setStudents([]);
          return;
        }

        const [profRes, attRes, excuseRes] = await Promise.all([
          supabase.from('profiles').select('id, display_name').in('id', studentIds),
          supabase
            .from('attendance_records')
            .select('id, student_id, status, excuse_reason, approved_at, approved_by')
            .eq('lesson_id', selectedLessonId),
          supabase
            .from('attendance_records')
            .select('student_id')
            .eq('group_id', currentLesson.group_id)
            .eq('status', 'excused'),
        ]);

        if (cancelled) return;
        if (profRes.error) throw profRes.error;
        if (attRes.error) throw attRes.error;

        const profMap = new Map((profRes.data ?? []).map((p) => [p.id, p.display_name]));
        const attMap = new Map((attRes.data ?? []).map((a) => [a.student_id, a]));

        // Count past excuses per student in this group
        const excuseCountMap = new Map<string, number>();
        for (const item of excuseRes.data ?? []) {
          excuseCountMap.set(item.student_id, (excuseCountMap.get(item.student_id) ?? 0) + 1);
        }

        const combined: StudentAttendanceRow[] = (members ?? []).map((m) => {
          const rec = attMap.get(m.student_id);
          return {
            student_id: m.student_id,
            membership_id: m.id,
            display_name: profMap.get(m.student_id) || m.student_id.slice(0, 8),
            status: rec ? (rec.status as any) : 'present',
            excuse_reason: rec?.excuse_reason || '',
            excuse_count_in_group: excuseCountMap.get(m.student_id) ?? 0,
            approved_at: rec?.approved_at ?? null,
            approved_by: rec?.approved_by ?? null,
            attendance_id: rec?.id,
          };
        });

        setStudents(combined);
      } catch (err: any) {
        if (!cancelled) setError(err?.message || String(err));
      } finally {
        if (!cancelled) setLoadingStudents(false);
      }
    }

    fetchAttendance();
    return () => {
      cancelled = true;
    };
  }, [selectedLessonId, lessons]);

  const activeLesson = lessons.find((l) => l.id === selectedLessonId);
  const isLessonApproved = students.length > 0 && students.some((s) => s.approved_at !== null);

  // 3. Update local student state
  function updateStudentState(studentId: string, updates: Partial<StudentAttendanceRow>) {
    setStudents((prev) =>
      prev.map((s) => (s.student_id === studentId ? { ...s, ...updates } : s)),
    );
  }

  // 4. Save attendance for one student
  async function handleSaveSingle(student: StudentAttendanceRow) {
    if (!supabase || !selectedLessonId) return;
    if (!student.status) return;

    if (student.status === 'excused' && student.excuse_count_in_group >= 3 && !student.attendance_id) {
      setToastNotice({
        kind: 'error',
        message: locale === 'ar'
          ? `لا يمكن قبول عذر رابع للطالب (${student.display_name}). تجاوز الحد الأقصى للأعذار (3 أعذار).`
          : `Max excuses exceeded (3) for student (${student.display_name}).`,
      });
      return;
    }

    setSavingStudentId(student.student_id);
    setToastNotice(null);

    try {
      const { data, error: rpcErr } = await supabase.rpc('record_attendance', {
        p_lesson_id: selectedLessonId,
        p_student_id: student.student_id,
        p_status: student.status,
        p_excuse_reason: student.status === 'excused' ? student.excuse_reason || 'عذر شخصي معتمد' : null,
      });

      if (rpcErr) throw rpcErr;

      updateStudentState(student.student_id, {
        attendance_id: (data as string) || student.attendance_id,
      });

      setToastNotice({
        kind: 'success',
        message: locale === 'ar'
          ? `تم حفظ حضور الطالب (${student.display_name}) بنجاح.`
          : `Attendance saved for (${student.display_name}).`,
      });
    } catch (e: any) {
      setToastNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشل حفظ الحضور.' : 'Failed to save attendance.'),
      });
    } finally {
      setSavingStudentId(null);
    }
  }

  // 5. Bulk save all students
  async function handleSaveAll() {
    if (!supabase || !selectedLessonId || students.length === 0) return;
    setSavingAll(true);
    setToastNotice(null);

    let successCount = 0;
    let lastError: string | null = null;

    for (const student of students) {
      try {
        const { data, error: rpcErr } = await supabase.rpc('record_attendance', {
          p_lesson_id: selectedLessonId,
          p_student_id: student.student_id,
          p_status: student.status || 'present',
          p_excuse_reason: student.status === 'excused' ? student.excuse_reason || 'عذر معتمد' : null,
        });
        if (rpcErr) throw rpcErr;
        if (data) student.attendance_id = data as string;
        successCount++;
      } catch (err: any) {
        lastError = err?.message || String(err);
      }
    }

    setSavingAll(false);

    if (lastError && successCount === 0) {
      setToastNotice({ kind: 'error', message: lastError });
    } else if (lastError) {
      setToastNotice({
        kind: 'error',
        message: locale === 'ar'
          ? `تم حفظ ${successCount} طلاب، وحدث خطأ في البعض: ${lastError}`
          : `Saved ${successCount} students; some failed: ${lastError}`,
      });
    } else {
      setToastNotice({
        kind: 'success',
        message: locale === 'ar'
          ? `تم حفظ حضور جميع الطلاب بنجاح (${successCount} طالب).`
          : `Attendance saved for all students (${successCount}).`,
      });
    }
  }

  // 6. Freeze & approve lesson attendance
  async function handleConfirmApproveAttendance() {
    if (!supabase || !selectedLessonId) return;
    setApprovingLesson(true);
    setToastNotice(null);

    try {
      // First ensure all are saved
      await handleSaveAll();

      const { error: rpcErr } = await supabase.rpc('approve_lesson_attendance', {
        p_lesson_id: selectedLessonId,
      });

      if (rpcErr) {
        // Fallback to individual approve_attendance
        for (const s of students) {
          if (s.attendance_id) {
            await supabase.rpc('approve_attendance', { p_attendance_id: s.attendance_id });
          }
        }
      }

      setToastNotice({
        kind: 'success',
        message: locale === 'ar'
          ? 'تم اعتماد وقفل الحضور نهائياً لهذه المحاضرة (غير قابل للتعديل بعد الآن).'
          : 'Lesson attendance approved and permanently frozen.',
      });

      const nowStr = new Date().toISOString();
      setStudents((prev) =>
        prev.map((s) => ({
          ...s,
          approved_at: s.approved_at || nowStr,
          approved_by: s.approved_by || user?.id || null,
        })),
      );
      setShowConfirmApproval(false);
    } catch (e: any) {
      setToastNotice({
        kind: 'error',
        message: e?.message || (locale === 'ar' ? 'فشل اعتماد حضور المحاضرة.' : 'Failed to approve attendance.'),
      });
    } finally {
      setApprovingLesson(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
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

      <div className="admin-table-card">
        <div className="admin-table-toolbar" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div>
            <strong>{t('كشف الحضور والغياب للمحاضرة')}</strong>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
              {t('رصد حالات الحضور والغياب والأعذار، والتجميد النهائي بقرار الاعتماد.')}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{t('المحاضرة:')}</span>
              <select
                value={selectedLessonId}
                onChange={(e) => setSelectedLessonId(e.target.value)}
                disabled={loadingLessons || savingAll || approvingLesson}
                style={{
                  fontSize: 12,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid var(--line)',
                  background: '#fff',
                  minWidth: 220,
                }}
              >
                {lessons.length === 0 ? (
                  <option value="">{locale === 'ar' ? 'لا توجد محاضرات مجدولة' : 'No lessons'}</option>
                ) : (
                  lessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.group?.code || 'Group'} — {new Date(l.starts_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US')}
                    </option>
                  ))
                )}
              </select>
            </label>

            {!isLessonApproved && (
              <>
                <button
                  type="button"
                  className="button button-light"
                  onClick={handleSaveAll}
                  disabled={savingAll || approvingLesson || students.length === 0}
                  style={{ minHeight: 34, fontSize: 12, padding: '0 12px' }}
                >
                  {savingAll ? t('جارٍ الحفظ…') : t('حفظ الحضور بالكامل')}
                </button>
                <button
                  type="button"
                  className="button button-blue"
                  onClick={() => setShowConfirmApproval(true)}
                  disabled={savingAll || approvingLesson || students.length === 0}
                  style={{ minHeight: 34, fontSize: 12, padding: '0 14px' }}
                >
                  {t('اعتماد وقفل نهائي')}
                </button>
              </>
            )}

            {isLessonApproved && (
              <span
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: '#def7ec',
                  color: 'var(--success)',
                  border: '1px solid #84e1bc',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {t('معتمد ومقفل')}
              </span>
            )}
          </div>
        </div>

        <div className="admin-table-scroll" role="region" aria-label={t('جدول رصد الحضور')} tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t('اسم الطالب')}</th>
                <th>{t('المجموعة')}</th>
                <th>{t('حالة الحضور')}</th>
                <th>{t('بيان العذر (إن وُجد)')}</th>
                <th>{t('سجل الأعذار')}</th>
                <th style={{ textAlign: 'center' }}>{t('الإجراء')}</th>
              </tr>
            </thead>
            <tbody>
              {loadingLessons || loadingStudents ? (
                [1, 2, 3].map((idx) => (
                  <tr key={`att-sk-${idx}`} className="table-skeleton-row">
                    <td colSpan={6}>
                      <div className="table-skeleton-bar" style={{ width: '85%' }} />
                    </td>
                  </tr>
                ))
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-empty-cell">
                    <span className="table-empty-icon" aria-hidden="true">
                      <IconUsers width={36} height={36} style={{ color: 'var(--muted)' }} />
                    </span>
                    <p className="table-empty-title">{t('لا يوجد طلاب مسجلون في هذه المجموعة')}</p>
                  </td>
                </tr>
              ) : (
                students.map((student) => {
                  const isLocked = isLessonApproved || !!student.approved_at;
                  const isSaving = savingStudentId === student.student_id;

                  return (
                    <tr key={student.student_id}>
                      <td style={{ fontWeight: 700 }}>{student.display_name}</td>
                      <td>{activeLesson?.group?.code || '—'}</td>
                      <td>
                        {isLocked ? (
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 700,
                              background:
                                student.status === 'present'
                                  ? '#def7ec'
                                  : student.status === 'absent'
                                    ? '#fde8e8'
                                    : '#fef08a',
                              color:
                                student.status === 'present'
                                  ? 'var(--success)'
                                  : student.status === 'absent'
                                    ? 'var(--danger)'
                                    : '#854d0e',
                            }}
                          >
                            {student.status === 'present'
                              ? (locale === 'ar' ? 'حاضر (معتمد)' : 'Present')
                              : student.status === 'absent'
                                ? (locale === 'ar' ? 'غائب' : 'Absent')
                                : (locale === 'ar' ? 'معتذر' : 'Excused')}
                          </span>
                        ) : (
                          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                              <input
                                type="radio"
                                name={`status_${student.student_id}`}
                                value="present"
                                checked={student.status === 'present'}
                                onChange={() => updateStudentState(student.student_id, { status: 'present' })}
                              />
                              <span style={{ color: 'var(--success)', fontWeight: 600 }}>{t('حاضر')}</span>
                            </label>

                            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                              <input
                                type="radio"
                                name={`status_${student.student_id}`}
                                value="absent"
                                checked={student.status === 'absent'}
                                onChange={() => updateStudentState(student.student_id, { status: 'absent' })}
                              />
                              <span style={{ color: 'var(--danger)', fontWeight: 600 }}>{t('غائب')}</span>
                            </label>

                            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                              <input
                                type="radio"
                                name={`status_${student.student_id}`}
                                value="excused"
                                checked={student.status === 'excused'}
                                onChange={() => updateStudentState(student.student_id, { status: 'excused' })}
                              />
                              <span style={{ color: 'var(--warn)', fontWeight: 600 }}>{t('معتذر')}</span>
                            </label>
                          </div>
                        )}
                      </td>
                      <td>
                        {student.status === 'excused' ? (
                          isLocked ? (
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                              {student.excuse_reason || '—'}
                            </span>
                          ) : (
                            <input
                              type="text"
                              value={student.excuse_reason}
                              onChange={(e) => updateStudentState(student.student_id, { excuse_reason: e.target.value })}
                              placeholder={t('سبب العذر…')}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 6,
                                border: '1px solid var(--line)',
                                fontSize: 12,
                                width: 140,
                              }}
                            />
                          )
                        ) : (
                          <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>
                        )}
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: student.excuse_count_in_group >= 3 ? 'var(--danger)' : 'var(--muted)',
                          }}
                        >
                          {student.excuse_count_in_group} / 3 {t('أعذار')}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {isLocked ? (
                          <span style={{ fontSize: 11, color: 'var(--success)', fontWeight: 700 }}>
                            {t('معتمد')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="button button-light"
                            onClick={() => handleSaveSingle(student)}
                            disabled={isSaving || savingAll}
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }}
                          >
                            {isSaving ? '…' : t('حفظ')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal for Final Approval */}
      {showConfirmApproval && (
        <div
          ref={approvalModal.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('تأكيد اعتماد وقفل حضور المحاضرة')}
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
              {t('تأكيد اعتماد وقفل حضور المحاضرة')}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.5, color: 'var(--ink)' }}>
              {t(
                'تنبيه نظامي: اعتماد الحضور إجراء نهائي لا رجعة فيه. سيتم تجميد سجلات الحضور لهذه المحاضرة وحظر أي تعديل أو حذف مستقبلي عبر Triggers قاعدة البيانات.',
              )}
            </p>
            <p style={{ margin: '0 0 20px', fontSize: 12, color: 'var(--muted)' }}>
              {t('إجمالي الطلاب المرصودين:')} {students.length} {t('طالب')}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="button button-light"
                onClick={() => setShowConfirmApproval(false)}
                disabled={approvingLesson}
              >
                {t('إلغاء وتراجع')}
              </button>
              <button
                type="button"
                className="button"
                onClick={handleConfirmApproveAttendance}
                disabled={approvingLesson}
                style={{ background: 'var(--danger)', color: '#fff', border: 'none' }}
              >
                {approvingLesson ? t('جارٍ الاعتماد والقفل…') : t('تأكيد الاعتماد والقفل النهائي')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
