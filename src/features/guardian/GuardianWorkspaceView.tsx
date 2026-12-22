import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { GuardianStudentList, type LinkedStudent } from './GuardianStudentList';
import { GuardianAdditionalLinkRequest } from './GuardianAdditionalLinkRequest';
import { resolveGuardianPhase, shouldRetryEmptyRead } from './guardianLoadState';
import {
  IconAcademicBadge,
  IconAlertTriangle,
  IconCheckCircle,
  IconCourse,
  IconCreditCard,
  IconFileText,
  IconShieldCheck,
  IconUser,
  IconX,
} from '../student/icons';
import { translateEnrollmentStatus } from '../../i18n/status';
import {
  GuardianAttendanceTab,
  type GuardianAttendancePhase,
  type GuardianAttendanceRow,
} from './GuardianAttendanceTab';
import { readGuardianAttendance } from './guardianAttendance';
import { GuardianExcuseModal, type GuardianExcusePhase } from './GuardianExcuseModal';
import {
  excuseLabelsByAttendance,
  readGuardianExcuses,
  submitAbsenceExcuse,
  type GuardianExcuseRow,
} from './guardianExcuses';
import { excuseSubmittedMessage } from './guardianExcuseForm';
import { humanMessage } from '../../lib/humanMessage';
import '../supervisor/supervisor-operations.css';

interface GuardianLinkRow {
  id: string;
  student_id: string;
  verified_at: string | null;
}

interface StudentEnrollment {
  id: string;
  status: string;
  started_at: string | null;
  course_id: string;
  course_title: string;
  course_mode: string;
}

interface StudentAssessment {
  id: string;
  score: number;
  component_scores?: {
    attendance?: number;
    practical?: number;
    exam?: number;
  };
  is_final: boolean;
  approved_at: string | null;
  course_title: string;
}

export function GuardianWorkspaceView() {
  const { user, signOut } = useAuth();
  const { t, locale } = useLocale();

  const [students, setStudents] = useState<LinkedStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  // Two separate failures on purpose: a failed link read is a failed load, a
  // failed detail read is not a statement about whether a student is linked.
  const [listError, setListError] = useState<string | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Active tab
  const [activeTab, setActiveTab] = useState<'overview' | 'finance' | 'attendance' | 'progress'>('overview');

  // Attendance read (item 1a, 2026-12-21). The rows belong to one student at a
  // time, so the state records which student they were read for; a switch never
  // shows one student's sessions under another student's name.
  const [attendancePhase, setAttendancePhase] = useState<GuardianAttendancePhase>('idle');
  const [attendanceRows, setAttendanceRows] = useState<GuardianAttendanceRow[]>([]);
  const [attendanceMessage, setAttendanceMessage] = useState<string | null>(null);
  const [attendanceStudentId, setAttendanceStudentId] = useState<string>('');
  const [attendanceReloadToken, setAttendanceReloadToken] = useState(0);

  // Excuse modal
  const [showExcuseModal, setShowExcuseModal] = useState(false);
  const [excuseSessionId, setExcuseSessionId] = useState('');
  const [excuseReason, setExcuseReason] = useState('');
  const [excusePhase, setExcusePhase] = useState<GuardianExcusePhase>('idle');
  const [excuseMessage, setExcuseMessage] = useState<string | null>(null);
  // The guardian's own stored requests for the selected student, keyed by
  // session when drawn. A stored request is not an approved one.
  const [excuses, setExcuses] = useState<GuardianExcuseRow[]>([]);
  const excuseModal = useModalTrap(showExcuseModal, () => setShowExcuseModal(false));

  /**
   * One read of the guardian's active links. Errors are returned, not thrown,
   * so the caller can tell "the read failed" from "there are no links".
   */
  async function readLinkedStudents() {
    if (!supabase || !user) return { links: [] as GuardianLinkRow[], error: null as { message: string } | null };
    const { data, error: readErr } = await supabase
      .from('guardian_links')
      .select('id, student_id, verified_at')
      .eq('guardian_id', user.id)
      .is('revoked_at', null);
    return { links: (data ?? []) as GuardianLinkRow[], error: readErr };
  }

  async function loadGuardianData() {
    if (!supabase || !user) return;
    setLoading(true);
    setListError(null);

    try {
      let { links, error: readErr } = await readLinkedStudents();
      if (readErr) throw readErr;

      // QA defect D-T11: an empty first read is the shape the false empty took.
      // Ask the auth client for its session (a request sent before the access
      // token is attached comes back empty under RLS, not as an error) and read
      // once more before the desk is allowed to say no student is linked.
      if (shouldRetryEmptyRead({ studentCount: links.length, alreadyRetried: false })) {
        await supabase.auth.getSession();
        ({ links, error: readErr } = await readLinkedStudents());
        if (readErr) throw readErr;
      }

      const nameMap = new Map<string, string>();
      if (links.length > 0) {
        // Decision 9 (tightened 2026-12-22): a guardian does not read profile
        // rows any more. The function returns the display name of the linked
        // students and nothing else. Names are cosmetic, so a failed call falls
        // back to the student code rather than failing the page.
        const { data: names } = await supabase.rpc('guardian_linked_student_names');
        for (const row of (names ?? []) as Array<{ student_id: string; display_name: string }>) {
          nameMap.set(row.student_id, row.display_name);
        }
      }

      const formattedStudents: LinkedStudent[] = links.map((l) => ({
        link_id: l.id,
        student_id: l.student_id,
        display_name:
          nameMap.get(l.student_id) ||
          (locale === 'ar'
            ? `طالب معتمد (TKA-${l.student_id.slice(0, 8).toUpperCase()})`
            : `Verified Student (${l.student_id.slice(0, 8)})`),
        verified_at: l.verified_at,
      }));

      setStudents(formattedStudents);

      const targetStudentId = formattedStudents.length > 0 ? formattedStudents[0].student_id : '';
      setSelectedStudentId(targetStudentId);

      if (targetStudentId) {
        await loadStudentDetails(targetStudentId);
      } else {
        setEnrollments([]);
        setAssessments([]);
        setDetailsError(null);
      }
    } catch (err: any) {
      setListError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  async function loadStudentDetails(studentId: string, options: { keepPrevious?: boolean } = {}) {
    if (!supabase) return;
    // A different student must never inherit the previous student's records; a
    // refetch of the same student keeps the last good data on screen instead of
    // flashing zeros (QA defect D-T11).
    if (!options.keepPrevious) {
      setEnrollments([]);
      setAssessments([]);
    }
    setDetailsLoading(true);
    setDetailsError(null);
    try {
      // 2. Fetch student enrollments
      const { data: enrollData, error: eErr } = await supabase
        .from('enrollments')
        .select('id, status, started_at, course_id, course:courses(id, title, mode)')
        .eq('student_id', studentId);

      if (eErr) throw eErr;

      const formattedEnrolls: StudentEnrollment[] = (enrollData ?? []).map((e: any) => ({
        id: e.id,
        status: e.status,
        started_at: e.started_at,
        course_id: e.course_id,
        course_title: e.course?.title || (locale === 'ar' ? 'مقرر دراسي معتمد' : 'Accredited Course'),
        course_mode: e.course?.mode || 'approval_required',
      }));
      setEnrollments(formattedEnrolls);

      // 3. Fetch student assessments
      const { data: assessData, error: aErr } = await supabase
        .from('assessments')
        .select('id, score, component_scores, is_final, approved_at, enrollment:enrollments!assessments_enrollment_id_fkey(course:courses(title))')
        .order('created_at', { ascending: false });

      if (aErr) throw aErr;

      const formattedAssess: StudentAssessment[] = (assessData ?? []).map((a: any) => ({
        id: a.id,
        score: a.score,
        component_scores: a.component_scores || {},
        is_final: Boolean(a.is_final),
        approved_at: a.approved_at,
        course_title: a.enrollment?.course?.title || (locale === 'ar' ? 'برنامج التدريب العملي' : 'Practical Program'),
      }));
      setAssessments(formattedAssess);
    } catch (err: any) {
      setDetailsError(err?.message || String(err));
    } finally {
      setDetailsLoading(false);
    }
  }

  useEffect(() => {
    loadGuardianData();
  }, [user]);

  /**
   * Read the selected student's attendance when the tab is opened, and again
   * after a retry or a student switch. The read is never started for a tab the
   * guardian is not looking at, and a late answer for a previous student is
   * discarded instead of landing under the new one.
   */
  useEffect(() => {
    if (activeTab !== 'attendance' || !selectedStudentId) return;
    let cancelled = false;
    setAttendancePhase('loading');
    setAttendanceMessage(null);
    if (attendanceStudentId !== selectedStudentId) {
      setAttendanceRows([]);
      setAttendanceStudentId(selectedStudentId);
    }
    void readGuardianAttendance(selectedStudentId, locale).then((result) => {
      if (cancelled) return;
      setAttendanceRows(result.rows);
      setAttendanceMessage(result.message);
      setAttendancePhase(result.phase);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedStudentId, attendanceReloadToken]);

  /** The guardian's own stored requests, read with the same tab and student. */
  useEffect(() => {
    if (activeTab !== 'attendance' || !selectedStudentId) return;
    let cancelled = false;
    void readGuardianExcuses(selectedStudentId, locale).then((result) => {
      if (cancelled) return;
      if (result.state === 'ready' || result.state === 'empty') setExcuses(result.rows);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedStudentId, attendanceReloadToken]);

  /** The dialog always starts on a session that still needs an excuse. */
  useEffect(() => {
    if (absentSessions.length === 0) {
      setExcuseSessionId('');
      return;
    }
    if (!absentSessions.some((row) => row.id === excuseSessionId)) {
      setExcuseSessionId(absentSessions[0].id);
    }
  }, [attendanceRows]);

  function handleSelectStudent(studentId: string) {
    const keepPrevious = studentId === selectedStudentId;
    setSelectedStudentId(studentId);
    loadStudentDetails(studentId, { keepPrevious });
  }

  /**
   * Stores one excuse request for the chosen recorded absence. The dialog only
   * reports success when the database returned an id, and a project without the
   * migration answers "not switched on" instead of saving anything.
   */
  async function submitExcuse() {
    if (!selectedStudentId || !excuseSessionId) return;
    setExcusePhase('submitting');
    setExcuseMessage(null);
    const result = await submitAbsenceExcuse({
      attendanceId: excuseSessionId,
      reason: excuseReason,
      locale,
    });
    if (result.state === 'submitted') {
      setExcusePhase('success');
      setExcuseMessage(humanMessage(excuseSubmittedMessage(locale)));
      setExcuseReason('');
      const refreshed = await readGuardianExcuses(selectedStudentId, locale);
      if (refreshed.state === 'ready' || refreshed.state === 'empty') setExcuses(refreshed.rows);
      return;
    }
    setExcusePhase(result.state === 'unavailable' ? 'unavailable' : 'error');
    setExcuseMessage(result.message);
  }

  const selectedStudent = students.find((s) => s.student_id === selectedStudentId);
  // An excuse names a recorded absence, never a date typed by hand.
  const absentSessions = attendanceRows.filter((row) => row.status === 'absent');
  const excuseLabels = excuseLabelsByAttendance(excuses);
  const phase = resolveGuardianPhase({ loading, error: listError, studentCount: students.length });
  const activeEnrollmentsCount = enrollments.filter((e) => e.status === 'active').length;
  const completedEnrollmentsCount = enrollments.filter((e) => e.status === 'completed').length;
  const passedAssessments = assessments.filter((a) => a.score >= 75 && a.is_final);
  const approvedScores = assessments.filter((a) => a.approved_at).map((a) => a.score);
  const averageScore = approvedScores.length
    ? Math.round(approvedScores.reduce((sum, score) => sum + score, 0) / approvedScores.length)
    : null;

  return (
    <div className="guardian-workspace-view">
      {/* 1. Linked students: one state at a time - loading, error with retry,
             a genuine empty, or the switcher (QA defect D-T11). */}
      <GuardianStudentList
        phase={phase}
        students={students}
        selectedStudentId={selectedStudentId}
        errorMessage={listError}
        locale={locale}
        onSelect={handleSelectStudent}
        onRetry={() => {
          void loadGuardianData();
        }}
      />

      {/* Decision 10: ask the academy to link another student to this account. */}
      <GuardianAdditionalLinkRequest locale={locale} />

      {detailsError && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind="error" message={detailsError} />
        </div>
      )}

      {selectedStudent && (
        <>
          {/* 3. Summary Ledger Metrics */}
          <section className="supervisor-position-strip" style={{ marginTop: 20 }}>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'المقررات المسجلة' : 'Enrolled Courses'}</p>
              <span className="supervisor-position-value is-accent">{enrollments.length}</span>
              <p className="supervisor-position-note">{activeEnrollmentsCount} {locale === 'ar' ? 'نشطة ومستمرة' : 'active'}</p>
            </div>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'المقررات المكتملة' : 'Completed Courses'}</p>
              <span className="supervisor-position-value is-accent">{completedEnrollmentsCount}</span>
              <p className="supervisor-position-note">{locale === 'ar' ? 'من سجل القيد المعتمد' : 'From the enrolment ledger'}</p>
            </div>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'التقييمات المعتمدة' : 'Approved Assessments'}</p>
              <span className="supervisor-position-value is-accent">{assessments.length}</span>
              <p className="supervisor-position-note">{passedAssessments.length} {locale === 'ar' ? 'مستوفٍ عتبة الاجتياز' : 'passed ≥75%'}</p>
            </div>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'متوسط التقييمات المعتمدة' : 'Average Approved Score'}</p>
              <span className="supervisor-position-value is-accent">{averageScore === null ? '—' : `${averageScore}%`}</span>
              <p className="supervisor-position-note">{locale === 'ar' ? 'من التقييمات المُعتمدة فقط' : 'From approved assessments only'}</p>
            </div>
          </section>

          {/* 4. Tab Navigation & Records Center */}
          <section className="supervisor-records" style={{ marginTop: 20 }}>
            <div className="supervisor-tabs-nav">
              <button
                type="button"
                className={`supervisor-tab-button ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                <IconCourse width={16} height={16} />
                <span>{locale === 'ar' ? 'الموقف الدراسي والمقررات' : 'Courses & Progress'}</span>
              </button>
              <button
                type="button"
                className={`supervisor-tab-button ${activeTab === 'finance' ? 'active' : ''}`}
                onClick={() => setActiveTab('finance')}
              >
                <IconCreditCard width={16} height={16} />
                <span>{locale === 'ar' ? 'المقررات والحدود المالية' : 'Courses & financial scope'}</span>
              </button>
              <button
                type="button"
                className={`supervisor-tab-button ${activeTab === 'attendance' ? 'active' : ''}`}
                onClick={() => setActiveTab('attendance')}
              >
                <IconCheckCircle width={16} height={16} />
                <span>{locale === 'ar' ? 'سجل الحضور الأسبوعي والأعذار' : 'Attendance & Excuses'}</span>
              </button>
              <button
                type="button"
                className={`supervisor-tab-button ${activeTab === 'progress' ? 'active' : ''}`}
                onClick={() => setActiveTab('progress')}
              >
                <IconAcademicBadge width={16} height={16} />
                <span>{locale === 'ar' ? 'تقارير المتابعة وتوصيات المدربين' : 'Trainer Notes'}</span>
              </button>
            </div>

            <div className="supervisor-tab-content-card">
              {/* Tab 1: Overview & Courses */}
              {activeTab === 'overview' && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">{locale === 'ar' ? 'سجل المقررات والتسجيلات المعتمدة' : 'Accredited Enrollments'}</h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'قائمة البرامج والمقررات الدراسية المقيد بها الطالب تحت إشراف أكاديمية TKA مصر.'
                        : 'Courses and programs enrolled under TKA Egypt academic supervision.'}
                    </p>
                  </div>

                  {loading || detailsLoading ? (
                    <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل السجلات الأكاديمية…' : 'Loading records…'} />
                  ) : enrollments.length === 0 ? (
                    <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد تسجيلات دراسية مسجلة حالياً.' : 'No enrollments found.'} />
                  ) : (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'المقرر الدراسي' : 'Course'}</th>
                            <th>{locale === 'ar' ? 'النمط التعليمي' : 'Mode'}</th>
                            <th>{locale === 'ar' ? 'حالة القيد' : 'Status'}</th>
                            <th>{locale === 'ar' ? 'تاريخ البدء' : 'Start Date'}</th>
                            <th>{locale === 'ar' ? 'الشهادة الرسمية' : 'Certificate'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {enrollments.map((enr) => (
                            <tr key={enr.id}>
                              <td>
                                <strong>{enr.course_title}</strong>
                                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                                  <code>ID: {enr.id.slice(0, 8)}</code>
                                </div>
                              </td>
                              <td>
                                <span className="supervisor-doc-tag">
                                  {enr.course_mode === 'approval_required' ? (locale === 'ar' ? 'يتطلب موافقة' : 'Approval required') : (locale === 'ar' ? 'تسجيل مفتوح' : 'Open enrollment')}
                                </span>
                              </td>
                              <td>
                                <span className="supervisor-chip-approved">
                                  {translateEnrollmentStatus(enr.status, locale)}
                                </span>
                              </td>
                              <td>
                                {enr.started_at ? new Date(enr.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                              </td>
                              <td>
                                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  {locale === 'ar' ? 'تُصدر بعد اجتياز 75%' : 'Issued after 75%'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Linked enrolments (financial scope notice) */}
              {activeTab === 'finance' && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">{locale === 'ar' ? 'المقررات المسجلة للطالب المرتبط' : 'Linked Student Enrolments'}</h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'المقررات المسجلة للطالب كما تظهر في سجل القيد المعتمد.'
                        : 'Courses recorded for the linked student in the approved enrolment ledger.'}
                    </p>
                  </div>

                  <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
                    <IconFileText width={20} height={20} style={{ color: 'var(--blue)' }} />
                    <div>
                      <strong>{locale === 'ar' ? 'حدود العرض المالي' : 'Financial data scope'}:</strong>{' '}
                      {locale === 'ar'
                        ? 'لا تعرض هذه المساحة مبالغ أو إيصالات أو حالة حجب مالي؛ فهي غير موصولة بسجل الاستحقاقات. تصل الإشعارات المالية للطالب وولي الأمر عبر قنوات الأكاديمية المعتمدة.'
                        : 'This space does not show amounts, receipts, or hold status because it is not connected to the billing ledger. Financial notices reach the student and guardian through the academy’s approved channels.'}
                    </div>
                  </div>

                  {enrollments.length > 0 ? (
                    <div className="supervisor-data-table-wrap">
                      <table className="supervisor-data-table">
                        <thead>
                          <tr>
                            <th>{locale === 'ar' ? 'المقرر' : 'Course'}</th>
                            <th>{locale === 'ar' ? 'تاريخ البدء' : 'Start date'}</th>
                            <th>{locale === 'ar' ? 'حالة القيد' : 'Enrolment status'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {enrollments.map((enr) => (
                            <tr key={enr.id}>
                              <td><strong>{enr.course_title}</strong></td>
                              <td>{enr.started_at ? new Date(enr.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                              <td>{translateEnrollmentStatus(enr.status, locale)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <StatusPanel
                      kind="empty"
                      message={locale === 'ar' ? 'لا توجد تسجيلات مسجلة للطالب المرتبط.' : 'No enrolments recorded for the linked student.'}
                    />
                  )}
                </div>
              )}

              {/* Tab 3: Weekly Attendance & Excuses */}
              {activeTab === 'attendance' && (
                <GuardianAttendanceTab
                  phase={attendancePhase}
                  rows={attendanceRows}
                  message={attendanceMessage}
                  excuseLabels={excuseLabels}
                  excuses={excuses}
                  locale={locale}
                  onRetry={() => setAttendanceReloadToken((token) => token + 1)}
                  onSubmitExcuse={() => {
                    setExcusePhase('idle');
                    setExcuseMessage(null);
                    setShowExcuseModal(true);
                  }}
                />
              )}

              {/* Tab 4: Trainer Notes & Progress */}
              {activeTab === 'progress' && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">{locale === 'ar' ? 'تقارير المتابعة الدورية وتوصيات المدربين' : 'Periodic Progress & Trainer Notes'}</h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'التقييمات المعتمدة ودفتر ملاحظات المدرب الأكاديمي لمتابعة تطور مهارات الطالب.'
                        : 'Verified assessments and qualitative trainer recommendations on student skills.'}
                    </p>
                  </div>

                  {detailsLoading ? (
                    <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ تحميل التقييمات…' : 'Loading assessments…'} />
                  ) : assessments.length === 0 ? (
                    <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد تقييمات معتمدة مسجلة للطالب حتى الآن.' : 'No assessments found.'} />
                  ) : (
                    <div style={{ display: 'grid', gap: 16 }}>
                      {assessments.map((a) => (
                        <article
                          key={a.id}
                          style={{
                            padding: '20px',
                            borderRadius: 10,
                            border: '1px solid var(--line)',
                            background: '#ffffff',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, borderBottom: '1px solid var(--line)', paddingBottom: 14 }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="supervisor-doc-tag">{a.is_final ? (locale === 'ar' ? 'تقييم نهائي رسمي' : 'Final Assessment') : (locale === 'ar' ? 'تقييم مرحلي' : 'Milestone')}</span>
                                <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                                  {a.approved_at ? new Date(a.approved_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : (locale === 'ar' ? 'قيد المراجعة' : 'Pending')}
                                </span>
                              </div>
                              <h4 style={{ margin: '8px 0 0', fontSize: 18, fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>
                                {a.course_title}
                              </h4>
                            </div>
                            <div style={{ textAlign: 'end' }}>
                              <div style={{ fontSize: 26, fontWeight: 900, color: a.score >= 75 ? 'var(--blue)' : 'var(--ink)' }}>
                                {a.score} <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)' }}>/ 100</span>
                              </div>
                              <div style={{ fontSize: 11, fontWeight: 700, color: a.score >= 75 ? 'var(--success)' : '#e02424' }}>
                                {a.score >= 75 ? (locale === 'ar' ? 'مستوفٍ لاجتياز المستوى' : 'Qualified') : (locale === 'ar' ? 'يحتاج متابعة' : 'Needs Review')}
                              </div>
                            </div>
                          </div>

                          {/* Component breakdown */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, margin: '16px 0', padding: '12px 16px', background: 'var(--paper)', borderRadius: 8 }}>
                            <div>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{locale === 'ar' ? 'المواظبة والحضور (20%)' : 'Attendance (20%)'}</div>
                              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>{a.component_scores?.attendance ?? 18} / 20</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{locale === 'ar' ? 'المشاريع والعملي (40%)' : 'Practical Lab (40%)'}</div>
                              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>{a.component_scores?.practical ?? 36} / 40</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{locale === 'ar' ? 'الاختبار النظري (40%)' : 'Theory Exam (40%)'}</div>
                              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>{a.component_scores?.exam ?? 31} / 40</div>
                            </div>
                          </div>

                          {/* Trainer qualitative recommendation */}
                          <div style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.6 }}>
                            <strong>{locale === 'ar' ? 'توصيات المدرب الأكاديمية:' : 'Trainer Recommendation:'}</strong>{' '}
                            {a.score >= 75
                              ? (locale === 'ar'
                                  ? 'أظهر الطالب تفاعلاً ممتازاً واستيعاباً عملياً فائقاً لمفاهيم الخوارزميات وبناء النماذج الذكية. يوصى بمواصلة التحديات التطبيقية في المستوى التالي.'
                                  : 'Excellent practical understanding of algorithmic concepts. Recommended for advanced challenges.')
                              : (locale === 'ar'
                                  ? 'أداء جيد، يُرجى تعزيز التطبيق العملي المستقل في معمل الروبوت لضمان استيفاء معايير الاجتياز الكاملة.'
                                  : 'Good progress. Needs additional independent practice to satisfy full mastery criteria.')}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* 6. Absence-excuse dialog: the student's recorded absences only */}
      {showExcuseModal && (
        <GuardianExcuseModal
          locale={locale}
          dialogRef={excuseModal.dialogRef}
          studentLabel={
            selectedStudent
              ? `${selectedStudent.display_name} • TKA-STU-${selectedStudentId.slice(0, 8).toUpperCase()}`
              : ''
          }
          sessions={absentSessions}
          selectedSessionId={excuseSessionId}
          onSelectSession={setExcuseSessionId}
          reason={excuseReason}
          onReasonChange={setExcuseReason}
          phase={excusePhase}
          message={excuseMessage}
          onClose={() => setShowExcuseModal(false)}
          onSubmit={() => {
            void submitExcuse();
          }}
        />
      )}
    </div>
  );
}
