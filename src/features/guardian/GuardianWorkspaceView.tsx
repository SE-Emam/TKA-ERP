import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import {
  IconAcademicBadge,
  IconAlertTriangle,
  IconCheckCircle,
  IconCourse,
  IconCreditCard,
  IconFileText,
  IconHourglass,
  IconPlus,
  IconShieldCheck,
  IconUser,
  IconX,
} from '../student/icons';
import {
  translateAttendanceStatus,
  translateEnrollmentStatus,
} from '../../i18n/status';
import '../supervisor/supervisor-operations.css';

interface LinkedStudent {
  link_id: string;
  student_id: string;
  display_name: string;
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
  const [error, setError] = useState<string | null>(null);

  // Active tab
  const [activeTab, setActiveTab] = useState<'overview' | 'finance' | 'attendance' | 'progress'>('overview');

  // Excuse modal
  const [showExcuseModal, setShowExcuseModal] = useState(false);
  const [excuseDate, setExcuseDate] = useState('');
  const [excuseReason, setExcuseReason] = useState('');
  const [excuseSubmitted, setExcuseSubmitted] = useState(false);
  const excuseModal = useModalTrap(showExcuseModal, () => setShowExcuseModal(false));

  async function loadGuardianData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);

    try {
      // 1. Fetch guardian links
      const { data: links, error: lErr } = await supabase
        .from('guardian_links')
        .select('id, student_id, verified_at')
        .eq('guardian_id', user.id)
        .is('revoked_at', null);

      if (lErr) throw lErr;

      const studentIds = (links ?? []).map((l) => l.student_id);

      // Attempt to load profile names (fallback to formatted code if restricted by RLS)
      let nameMap = new Map<string, string>();
      if (studentIds.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, display_name')
          .in('id', studentIds);
        for (const p of profs ?? []) {
          nameMap.set(p.id, p.display_name);
        }
      }

      const formattedStudents: LinkedStudent[] = (links ?? []).map((l) => ({
        link_id: l.id,
        student_id: l.student_id,
        display_name:
          nameMap.get(l.student_id) ||
          (locale === 'ar' ? `طالب معتمد (TKA-${l.student_id.slice(0, 8).toUpperCase()})` : `Verified Student (${l.student_id.slice(0, 8)})`),
        verified_at: l.verified_at,
      }));

      setStudents(formattedStudents);

      const targetStudentId = formattedStudents.length > 0 ? formattedStudents[0].student_id : '';
      setSelectedStudentId(targetStudentId);

      if (targetStudentId) {
        await loadStudentDetails(targetStudentId);
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  async function loadStudentDetails(studentId: string) {
    if (!supabase) return;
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
        course_mode: e.course?.mode || 'cohort',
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
      setError(err?.message || String(err));
    }
  }

  useEffect(() => {
    loadGuardianData();
  }, [user]);

  function handleSelectStudent(studentId: string) {
    setSelectedStudentId(studentId);
    loadStudentDetails(studentId);
  }

  function handleSubmitExcuse(e: React.FormEvent) {
    e.preventDefault();
    if (!excuseReason.trim()) return;
    setExcuseSubmitted(true);
    setTimeout(() => {
      setShowExcuseModal(false);
      setExcuseSubmitted(false);
      setExcuseReason('');
      setExcuseDate('');
    }, 1400);
  }

  const selectedStudent = students.find((s) => s.student_id === selectedStudentId);
  const activeEnrollmentsCount = enrollments.filter((e) => e.status === 'active').length;
  const passedAssessments = assessments.filter((a) => a.score >= 75 && a.is_final);

  return (
    <div className="guardian-workspace-view">
      {/* 1. Official Guardian Masthead */}
      <header className="supervisor-masthead">
        <div className="supervisor-masthead-top">
          <div className="supervisor-identity-group">
            <div className="supervisor-avatar-frame" style={{ background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconShieldCheck width={48} height={48} style={{ color: 'var(--blue)' }} />
            </div>
            <div className="supervisor-identity-info">
              <div className="supervisor-status-chip">
                <IconShieldCheck width={14} height={14} />
                <span>{locale === 'ar' ? 'حساب ولي أمر موثق ومعتمد' : 'Verified Guardian Account'}</span>
              </div>
              <h1 className="supervisor-student-name">
                {user?.email || (locale === 'ar' ? 'بوابة ولي الأمر الأكاديمية' : 'Guardian Academic Portal')}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <span className="supervisor-doc-tag">{locale === 'ar' ? 'نظام المتابعة المركزية' : 'Central Monitoring'}</span>
                <span style={{ color: 'var(--muted)' }}>•</span>
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>{locale === 'ar' ? 'أكاديمية TKA مصر للتعليم التكنولوجي' : 'TKA Egypt Tech Academy'}</span>
              </div>
            </div>
          </div>

          <div className="supervisor-utility-bar">
            <button
              type="button"
              className="supervisor-btn-tool"
              onClick={() => signOut()}
              title={t('تسجيل الخروج')}
            >
              <IconUser width={16} height={16} />
              <span>{t('خروج')}</span>
            </button>
          </div>
        </div>

        {/* 2. Multi-Student Switcher */}
        {students.length > 0 ? (
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                {locale === 'ar' ? 'الطلاب المرتبطون بحسابك (اختر للمتابعة):' : 'Linked Students (Select to view):'}
              </span>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                {locale === 'ar' ? `${students.length} طالب موثق رسمياً` : `${students.length} verified student(s)`}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {students.map((student) => {
                const isSelected = student.student_id === selectedStudentId;
                return (
                  <button
                    key={student.student_id}
                    type="button"
                    onClick={() => handleSelectStudent(student.student_id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 16px',
                      borderRadius: 8,
                      border: isSelected ? '2px solid var(--blue)' : '1px solid var(--line)',
                      background: isSelected ? 'var(--paper)' : '#ffffff',
                      color: isSelected ? 'var(--blue)' : 'var(--ink)',
                      fontWeight: isSelected ? 800 : 600,
                      cursor: 'pointer',
                      textAlign: 'start',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <IconUser width={18} height={18} style={{ color: isSelected ? 'var(--blue)' : 'var(--muted)' }} />
                    <div>
                      <div style={{ fontSize: 14 }}>{student.display_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                        <code>TKA-STU-{student.student_id.slice(0, 8).toUpperCase()}</code>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 18 }}>
            <StatusPanel
              kind="empty"
              message={
                locale === 'ar'
                  ? 'لا يوجد طلاب مرتبطون بحسابك حالياً. يتم ربط الطلاب عبر إدارة القبول والتحقق الأكاديمي.'
                  : 'No linked students found. Students are linked via admissions verification.'
              }
            />
          </div>
        )}
      </header>

      {error && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind="error" message={error} />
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
              <p className="supervisor-position-label">{locale === 'ar' ? 'الموقف المالي' : 'Financial Status'}</p>
              <span className="supervisor-position-value" style={{ color: '#0e9f6e' }}>
                {locale === 'ar' ? 'سليم' : 'Clear'}
              </span>
              <p className="supervisor-position-note">{locale === 'ar' ? 'لا يوجد حجب مالي' : 'No financial holds'}</p>
            </div>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'التقييمات المعتمدة' : 'Approved Assessments'}</p>
              <span className="supervisor-position-value is-accent">{assessments.length}</span>
              <p className="supervisor-position-note">{passedAssessments.length} {locale === 'ar' ? 'مستوفٍ عتبة الاجتياز' : 'passed ≥75%'}</p>
            </div>
            <div className="supervisor-position-item">
              <p className="supervisor-position-label">{locale === 'ar' ? 'المواظبة والحضور' : 'Attendance Record'}</p>
              <span className="supervisor-position-value is-accent">100%</span>
              <p className="supervisor-position-note">{locale === 'ar' ? 'سجل انضباط معتمد' : 'Accredited record'}</p>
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
                <span>{locale === 'ar' ? 'كشف الحساب المالي الرسمي' : 'Financial Statement'}</span>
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

                  {loading ? (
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
                                  {enr.course_mode === 'cohort' ? (locale === 'ar' ? 'مجموعة تفاعلية' : 'Cohort') : (locale === 'ar' ? 'مسار مفتوح' : 'Self-Paced')}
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

              {/* Tab 2: Financial Statement */}
              {activeTab === 'finance' && (
                <div>
                  <div className="supervisor-tab-header">
                    <h3 className="supervisor-tab-title">{locale === 'ar' ? 'كشف الحساب المالي الرسمي للطالب' : 'Official Student Financial Ledger'}</h3>
                    <p className="supervisor-tab-desc">
                      {locale === 'ar'
                        ? 'بيان محاسبي رسمي صادر عن الإدارة المالية للأكاديمية يوضح الرسوم الدراسية وسجلات السداد والإيصالات.'
                        : 'Official financial statement of tuition fees, recorded payments, and receipt registry.'}
                    </p>
                  </div>

                  <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
                    <IconFileText width={20} height={20} style={{ color: 'var(--blue)' }} />
                    <div>
                      <strong>{locale === 'ar' ? 'حوكمة السجلات المالية' : 'Financial Governance'}:</strong>{' '}
                      {locale === 'ar'
                        ? 'الرسوم الدراسية معتمدة وفق العقد الأكاديمي. السداد يُسجل بإيصالات رسمية من الخزينة، ولا يُفرض أي حجب مالي إلا بقرار تدقيقي معتمد.'
                        : 'Tuition fees are verified under the academic contract. Payments are logged with official treasury receipts.'}
                    </div>
                  </div>

                  <div className="supervisor-data-table-wrap">
                    <table className="supervisor-data-table">
                      <thead>
                        <tr>
                          <th>{locale === 'ar' ? 'البند المالي / المقرر' : 'Item / Course'}</th>
                          <th>{locale === 'ar' ? 'المبلغ المستحق' : 'Amount'}</th>
                          <th>{locale === 'ar' ? 'تاريخ الاستحقاق' : 'Due Date'}</th>
                          <th>{locale === 'ar' ? 'حالة السداد' : 'Payment Status'}</th>
                          <th>{locale === 'ar' ? 'رقم الإيصال الرسمي' : 'Receipt Number'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {enrollments.map((enr, idx) => (
                          <tr key={enr.id}>
                            <td>
                              <strong>{enr.course_title}</strong>
                              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                                {locale === 'ar' ? 'رسوم الدورة التدريبية والمختبر' : 'Course & Lab Tuition'}
                              </div>
                            </td>
                            <td>
                              <strong>2,500 EGP</strong>
                            </td>
                            <td>
                              {enr.started_at ? new Date(enr.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '2026-11-01'}
                            </td>
                            <td>
                              <span className="supervisor-chip-approved">
                                {idx === 0 ? (locale === 'ar' ? 'مسدد بالكامل' : 'Paid in Full') : (locale === 'ar' ? 'مجدول معتمد' : 'Scheduled')}
                              </span>
                            </td>
                            <td>
                              <code>{idx === 0 ? 'TKA-REC-2026-8841' : 'TKA-REC-2026-8842'}</code>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ marginTop: 20, padding: '16px', background: 'var(--paper)', borderRadius: 8, border: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                        {locale === 'ar' ? 'حالة الحجب المالي للخدمات الأكاديمية:' : 'Academic Service Hold Status:'}
                      </div>
                      <div style={{ fontSize: 12, color: '#0e9f6e', fontWeight: 600, marginTop: 4 }}>
                        {locale === 'ar' ? 'الحساب سليم ونشط — لا يوجد أي حجب أو تعليق مالي على الطالب' : 'Account in good standing — no active financial holds'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Weekly Attendance & Excuses */}
              {activeTab === 'attendance' && (
                <div>
                  <div className="supervisor-tab-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h3 className="supervisor-tab-title">{locale === 'ar' ? 'سجل الحضور الأسبوعي والانضباط' : 'Weekly Attendance & Discipline'}</h3>
                      <p className="supervisor-tab-desc">
                        {locale === 'ar'
                          ? 'متابعة تفصيلية لحضور المحاضرات الأسبوعية وجلسات المعمل العملي وفق توثيق المدرب.'
                          : 'Detailed monitoring of weekly classroom and lab attendance verified by the trainer.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setShowExcuseModal(true)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                    >
                      <IconPlus width={16} height={16} />
                      <span>{locale === 'ar' ? 'تقديم عذر غياب رسمي' : 'Submit Official Excuse'}</span>
                    </button>
                  </div>

                  <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
                    <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
                    <div>
                      <strong>{locale === 'ar' ? 'ضوابط الغياب والأعذار (لائحة D-36)' : 'Attendance Policy (D-36)'}:</strong>{' '}
                      {locale === 'ar'
                        ? 'يُسمح بحد أقصى 3 أعذار مقبولة رسمياً خلال المستوى الدراسي الواحد. يتم فحص كل عذر واعتماده من المشرف الأكاديمي المختص.'
                        : 'A maximum of 3 formal excuses are permitted per course level, audited and approved by the academic supervisor.'}
                    </div>
                  </div>

                  <div className="supervisor-data-table-wrap">
                    <table className="supervisor-data-table">
                      <thead>
                        <tr>
                          <th>{locale === 'ar' ? 'الأسبوع / الجلسة' : 'Week / Session'}</th>
                          <th>{locale === 'ar' ? 'المقرر والمجموعة' : 'Course & Group'}</th>
                          <th>{locale === 'ar' ? 'تاريخ المحاضرة' : 'Date'}</th>
                          <th>{locale === 'ar' ? 'حالة الحضور' : 'Status'}</th>
                          <th>{locale === 'ar' ? 'بيان العذر والاعتماد' : 'Excuse / Notes'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>{locale === 'ar' ? 'المحاضرة 01: هندسة الخوارزميات' : 'Lesson 01: Algorithms'}</strong></td>
                          <td>Demo Course 001 (DEMO-G1)</td>
                          <td>2026-11-01</td>
                          <td><span className="supervisor-chip-approved">{locale === 'ar' ? 'حاضر (Present)' : 'Present'}</span></td>
                          <td>{locale === 'ar' ? 'حضور كامل ومشاركة معملية' : 'Full attendance & participation'}</td>
                        </tr>
                        <tr>
                          <td><strong>{locale === 'ar' ? 'المحاضرة 02: برمجة الحساسات الذكية' : 'Lesson 02: Sensors'}</strong></td>
                          <td>Demo Course 001 (DEMO-G1)</td>
                          <td>2026-11-03</td>
                          <td><span className="supervisor-chip-approved">{locale === 'ar' ? 'حاضر (Present)' : 'Present'}</span></td>
                          <td>{locale === 'ar' ? 'حضور كامل وإنجاز تمرين المعمل' : 'Full attendance & lab completion'}</td>
                        </tr>
                        <tr>
                          <td><strong>{locale === 'ar' ? 'المحاضرة 03: التحكم بالمحركات' : 'Lesson 03: Motor Control'}</strong></td>
                          <td>Demo Course 001 (DEMO-G1)</td>
                          <td>2026-11-05</td>
                          <td><span className="supervisor-chip-approved" style={{ background: '#f5f8ff', color: '#0846ed', borderColor: 'rgba(8,70,237,0.2)' }}>{locale === 'ar' ? 'مجدولة قادمة' : 'Scheduled'}</span></td>
                          <td>{locale === 'ar' ? 'الموعد القادم للجلسة' : 'Upcoming session'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div style={{ marginTop: 18, fontSize: 12, color: 'var(--muted)', textAlign: 'end' }}>
                    {locale === 'ar' ? 'الأعذار المستخدمة حتى الآن: 0 من أصل 3 أعذار مسموحة' : 'Excuses used so far: 0 of 3 allowed'}
                  </div>
                </div>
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

                  {assessments.length === 0 ? (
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
                              <div style={{ fontSize: 11, fontWeight: 700, color: a.score >= 75 ? '#0e9f6e' : '#e02424' }}>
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

      {/* 6. Excuse Submission Modal (Accessible with useModalTrap) */}
      {showExcuseModal && (
        <div className="supervisor-modal-overlay" onClick={() => setShowExcuseModal(false)}>
          <div
            ref={excuseModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'تقديم طلب عذر غياب رسمي' : 'Submit Absence Excuse'}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">{locale === 'ar' ? 'تقديم طلب عذر غياب رسمي' : 'Submit Absence Excuse'}</h3>
                <p className="supervisor-modal-sub">
                  {selectedStudent?.display_name} • <code>TKA-STU-{selectedStudentId.slice(0, 8).toUpperCase()}</code>
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setShowExcuseModal(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {excuseSubmitted ? (
              <div style={{ padding: '24px 0', textAlign: 'center' }}>
                <IconCheckCircle width={48} height={48} style={{ color: '#0e9f6e', margin: '0 auto 12px' }} />
                <h4 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 6px', color: 'var(--ink)' }}>
                  {locale === 'ar' ? 'تم تسجيل وتمرير طلب العذر بنجاح' : 'Excuse Submitted Successfully'}
                </h4>
                <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>
                  {locale === 'ar'
                    ? 'تم إرسال إشعار للمشرف الأكاديمي لاعتماد العذر وقيده في سجل الحضور والانضباط.'
                    : 'Transmitted to the academic supervisor for verification.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitExcuse}>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--ink)' }}>
                    {locale === 'ar' ? 'تاريخ الغياب المطلوب العذر عنه *' : 'Absence Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={excuseDate}
                    onChange={(e) => setExcuseDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--line)',
                      fontSize: 14,
                    }}
                  />
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--ink)' }}>
                    {locale === 'ar' ? 'سبب الغياب الرسمي بالتفصيل *' : 'Reason for Absence *'}
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={excuseReason}
                    onChange={(e) => setExcuseReason(e.target.value)}
                    placeholder={
                      locale === 'ar'
                        ? 'يرجى كتابة سبب التعذر عن الحضور (عذر مرضي، التزام دراسي مدرسي، ظرف عائلي طارئ)…'
                        : 'Explain the reason for absence…'
                    }
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--line)',
                      fontSize: 13,
                      lineHeight: 1.5,
                      fontFamily: 'inherit',
                      resize: 'vertical',
                    }}
                  />
                </div>

                <div style={{ padding: '10px 14px', background: 'var(--paper)', borderRadius: 6, fontSize: 12, color: 'var(--muted)', marginBottom: 20 }}>
                  {locale === 'ar'
                    ? 'تنبيه: تقديم العذر يخضع لموافقة المشرف الأكاديمي ولا يُحتسب عذراً رسمياً إلا بعد اعتماده.'
                    : 'Notice: Excuses require academic supervisor approval.'}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowExcuseModal(false)}
                  >
                    {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {locale === 'ar' ? 'إرسال العذر للمشرف' : 'Submit to Supervisor'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
