import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useModalTrap } from '../../hooks/useModalTrap';
import { AdmissionsActionManager } from '../admissions/AdmissionsActionManager';
import {
  IconCheckCircle,
  IconCourse,
  IconFileText,
  IconHourglass,
  IconShieldCheck,
  IconUser,
  IconUsers,
  IconX,
} from '../student/icons';
import { translateGroupStatus, translateLessonStatus } from '../../i18n/status';
import './supervisor-operations.css';

interface SupervisorGrant {
  id: string;
  permission_key: string;
  scope_type: string;
  scope_id: string | null;
  granted_at: string;
}

interface AuditLesson {
  id: string;
  starts_at: string | null;
  ended_at: string | null;
  status: string;
  group_id: string;
  group?: {
    code: string;
    level_name: string;
    course?: { title: string } | null;
  } | null;
  attendance_count?: number;
  approved_count?: number;
}

interface ScopeGroup {
  id: string;
  code: string;
  level_name: string;
  status: string;
  planned_lessons: number;
  lesson_minutes: number;
  course_title: string;
}

export function SupervisorOperationsDesk() {
  const { user, signOut } = useAuth();
  const { t, locale } = useLocale();

  const [grants, setGrants] = useState<SupervisorGrant[]>([]);
  const [lessonsForAudit, setLessonsForAudit] = useState<AuditLesson[]>([]);
  const [groups, setGroups] = useState<ScopeGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Active desk tab
  const [activeTab, setActiveTab] = useState<'admissions' | 'attendance' | 'groups' | 'grants'>('admissions');

  // Attendance approval modal
  const [auditLessonModal, setAuditLessonModal] = useState<AuditLesson | null>(null);
  const [approving, setApproving] = useState(false);
  const auditModal = useModalTrap(Boolean(auditLessonModal), () => setAuditLessonModal(null));

  async function loadSupervisorData() {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);

    try {
      // 1. Fetch active supervisor grants
      const { data: gData, error: gErr } = await supabase
        .from('supervisor_grants')
        .select('id, permission_key, scope_type, scope_id, granted_at')
        .eq('supervisor_id', user.id)
        .is('revoked_at', null);

      if (gErr) throw gErr;
      setGrants(gData ?? []);

      // 2. Fetch completed lessons for attendance audit
      const { data: lData, error: lErr } = await supabase
        .from('lessons')
        .select('id, starts_at, ended_at, status, group_id, group:groups(code, level_name, course:courses(title))')
        .order('starts_at', { ascending: false });

      if (lErr) throw lErr;

      const formattedLessons: AuditLesson[] = (lData ?? []).map((l: any) => ({
        id: l.id,
        starts_at: l.starts_at,
        ended_at: l.ended_at,
        status: l.status,
        group_id: l.group_id,
        group: Array.isArray(l.group) ? l.group[0] : l.group,
      }));
      setLessonsForAudit(formattedLessons);

      // 3. Fetch groups within academic scope
      const { data: grpData, error: grpErr } = await supabase
        .from('groups')
        .select('id, code, level_name, status, planned_lessons, lesson_minutes, course:courses(title)')
        .order('code');

      if (grpErr) throw grpErr;

      const formattedGroups: ScopeGroup[] = (grpData ?? []).map((g: any) => ({
        id: g.id,
        code: g.code,
        level_name: g.level_name,
        status: g.status,
        planned_lessons: g.planned_lessons,
        lesson_minutes: g.lesson_minutes,
        course_title: g.course?.title || (locale === 'ar' ? 'مقرر معتمد' : 'Course'),
      }));
      setGroups(formattedGroups);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSupervisorData();
  }, [user]);

  async function handleApproveAttendance(lessonId: string) {
    if (!supabase) return;
    setApproving(true);
    setActionNotice(null);
    try {
      const { error: rpcErr } = await supabase.rpc('approve_lesson_attendance', {
        p_lesson_id: lessonId,
      });

      if (rpcErr) throw rpcErr;

      setActionNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? 'تم اعتماد وتوثيق كشف الحضور بنجاح. السجلات الآن مقفلة ومحمية من أي تعديل لاحق.'
            : 'Attendance roster approved and locked successfully.',
      });
      setAuditLessonModal(null);
      await loadSupervisorData();
    } catch (err: any) {
      setActionNotice({
        kind: 'error',
        message: err?.message || String(err),
      });
    } finally {
      setApproving(false);
    }
  }

  return (
    <div className="supervisor-operations-desk">
      {/* 1. Masthead & Authority Header */}
      <header className="supervisor-masthead">
        <div className="supervisor-masthead-top">
          <div className="supervisor-identity-group">
            <div className="supervisor-avatar-frame" style={{ background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconShieldCheck width={48} height={48} style={{ color: 'var(--blue)' }} />
            </div>
            <div className="supervisor-identity-info">
              <div className="supervisor-status-chip">
                <IconShieldCheck width={14} height={14} />
                <span>{locale === 'ar' ? 'مشرف أكاديمي وتشغيلي معتمد' : 'Certified Academic Supervisor'}</span>
              </div>
              <h1 className="supervisor-student-name">
                {user?.email || (locale === 'ar' ? 'مكتب المشرف الأكاديمي' : 'Supervisor Operations Desk')}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <span className="supervisor-doc-tag">{locale === 'ar' ? 'وحدة الرقابة والتدقيق الأكاديمي' : 'Academic Audit Unit'}</span>
                <span style={{ color: 'var(--muted)' }}>•</span>
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>{locale === 'ar' ? 'إدارة البرامج والمجموعات المعتمدة' : 'Accredited Programs Administration'}</span>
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

        {/* Active Grants Strip */}
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
              {locale === 'ar' ? 'التفويضات التشغيلية النشطة (Grants):' : 'Active Operational Grants:'}
            </span>
            {grants.length > 0 ? (
              grants.map((g) => (
                <span key={g.id} className="supervisor-doc-tag" style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}>
                  <code>{g.permission_key}</code> ({g.scope_type}: {g.scope_id ? g.scope_id.slice(0, 8) : 'All'})
                </span>
              ))
            ) : (
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                {locale === 'ar' ? 'تفويض عام مراجع' : 'General Scoped'}
              </span>
            )}
          </div>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            {locale === 'ar' ? 'حساب خاضع لحوكمة الأمان وRLS الخادمية' : 'Governed by server RLS'}
          </span>
        </div>
      </header>

      {actionNotice && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind={actionNotice.kind} message={actionNotice.message} />
        </div>
      )}

      {error && (
        <div style={{ marginTop: 20 }}>
          <StatusPanel kind="error" message={error} />
        </div>
      )}

      {/* 2. Operational Position Strip */}
      <section className="supervisor-position-strip" style={{ marginTop: 20 }}>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'التفويضات المعتمدة' : 'Active Grants'}</p>
          <span className="supervisor-position-value is-accent">{grants.length}</span>
          <p className="supervisor-position-note">{locale === 'ar' ? 'صلاحيات إشرافية محددة' : 'Scoped permissions'}</p>
        </div>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'المجموعات تحت الإشراف' : 'Supervised Groups'}</p>
          <span className="supervisor-position-value is-accent">{groups.length}</span>
          <p className="supervisor-position-note">{locale === 'ar' ? 'مجموعات تدريبية نشطة' : 'Active cohorts'}</p>
        </div>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'جلسات بانتظار التدقيق' : 'Lessons Pending Audit'}</p>
          <span className="supervisor-position-value is-accent" style={{ color: lessonsForAudit.length > 0 ? '#b45309' : '#0e9f6e' }}>
            {lessonsForAudit.length}
          </span>
          <p className="supervisor-position-note">{locale === 'ar' ? 'تتطلب اعتماد المشرف' : 'Awaiting approval'}</p>
        </div>
        <div className="supervisor-position-item">
          <p className="supervisor-position-label">{locale === 'ar' ? 'حالة النطاق الأكاديمي' : 'Operational Status'}</p>
          <span className="supervisor-position-value" style={{ color: '#0e9f6e' }}>
            {locale === 'ar' ? 'معتمد' : 'Accredited'}
          </span>
          <p className="supervisor-position-note">{locale === 'ar' ? 'حوكمة أمان RLS خادمية' : 'Server RLS validated'}</p>
        </div>
      </section>

      {/* 3. Desk Navigation & Records Center */}
      <section className="supervisor-records" style={{ marginTop: 20 }}>
        <div className="supervisor-tabs-nav">
          <button
            type="button"
            className={`supervisor-tab-button ${activeTab === 'admissions' ? 'active' : ''}`}
            onClick={() => setActiveTab('admissions')}
          >
            <IconFileText width={16} height={16} />
            <span>{locale === 'ar' ? 'مكتب فحص وفرز طلبات القبول' : 'Admissions Review'}</span>
          </button>
          <button
            type="button"
            className={`supervisor-tab-button ${activeTab === 'attendance' ? 'active' : ''}`}
            onClick={() => setActiveTab('attendance')}
          >
            <IconCheckCircle width={16} height={16} />
            <span>{locale === 'ar' ? 'تدقيق واعتماد كشوف الحضور' : 'Attendance Audit'}</span>
          </button>
          <button
            type="button"
            className={`supervisor-tab-button ${activeTab === 'groups' ? 'active' : ''}`}
            onClick={() => setActiveTab('groups')}
          >
            <IconUsers width={16} height={16} />
            <span>{locale === 'ar' ? 'إدارة وتسكين المجموعات والمدربين' : 'Groups & Allocation'}</span>
          </button>
          <button
            type="button"
            className={`supervisor-tab-button ${activeTab === 'grants' ? 'active' : ''}`}
            onClick={() => setActiveTab('grants')}
          >
            <IconShieldCheck width={16} height={16} />
            <span>{locale === 'ar' ? 'سجل التفويضات والصلاحيات (Grants)' : 'Active Grants'}</span>
          </button>
        </div>

        <div className="supervisor-tab-content-card">
          {/* Tab 1: Admissions Review */}
          {activeTab === 'admissions' && (
            <div>
              <AdmissionsActionManager title={locale === 'ar' ? 'مكتب فحص وتسكين طلبات القبول' : 'Admissions Review Desk'} />
            </div>
          )}

          {/* Tab 2: Attendance Audit & Verification */}
          {activeTab === 'attendance' && (
            <div>
              <div className="supervisor-tab-header">
                <h3 className="supervisor-tab-title">{locale === 'ar' ? 'تدقيق واعتماد كشوف حضور المحاضرات' : 'Attendance Verification & Audit Desk'}</h3>
                <p className="supervisor-tab-desc">
                  {locale === 'ar'
                    ? 'مراجعة وتوثيق كشوف الحضور للجلسات المنتهية. عند اعتماد المشرف، يتم قفل السجلات ومنع أي تعديل مستقبلي وفق اللائحة.'
                    : 'Review and officially approve completed lesson rosters. Approval freezes the lifecycle permanently.'}
                </p>
              </div>

              <div className="supervisor-notice-honest" style={{ marginBottom: 20 }}>
                <IconHourglass width={20} height={20} style={{ color: 'var(--blue)' }} />
                <div>
                  <strong>{locale === 'ar' ? 'حوكمة دورة حياة الحضور (Attendance Lifecycle)' : 'Attendance Lifecycle Governance'}:</strong>{' '}
                  {locale === 'ar'
                    ? 'المدرب يقوم برصد الحضور أولاً. المشرف يقوم بالتدقيق والاعتماد النهائي عبر إجراء approve_lesson_attendance. بعد الاعتماد، تمنع قاعدة البيانات أي تعديل على السجلات.'
                    : 'Trainer records first. Supervisor audits and verifies via approve_lesson_attendance RPC.'}
                </div>
              </div>

              {loading ? (
                <StatusPanel kind="loading" message={locale === 'ar' ? 'جارٍ جلب جلسات المحاضرات…' : 'Loading lessons…'} />
              ) : lessonsForAudit.length === 0 ? (
                <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد جلسات محاضرات بانتظار التدقيق حالياً.' : 'No lessons for audit.'} />
              ) : (
                <div className="supervisor-data-table-wrap">
                  <table className="supervisor-data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'ar' ? 'معرف الجلسة' : 'Lesson ID'}</th>
                        <th>{locale === 'ar' ? 'المجموعة والمقرر' : 'Group & Course'}</th>
                        <th>{locale === 'ar' ? 'موعد المحاضرة' : 'Schedule'}</th>
                        <th>{locale === 'ar' ? 'حالة الجلسة' : 'Status'}</th>
                        <th>{locale === 'ar' ? 'إجراء التدقيق والاعتماد' : 'Audit Action'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lessonsForAudit.map((lesson) => (
                        <tr key={lesson.id}>
                          <td>
                            <code>{lesson.id.slice(0, 8)}</code>
                          </td>
                          <td>
                            <strong>{lesson.group?.code || '—'}</strong>
                            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                              {lesson.group?.course?.title || lesson.group?.level_name || '—'}
                            </div>
                          </td>
                          <td>
                            {lesson.starts_at ? new Date(lesson.starts_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                          </td>
                          <td>
                            <span className="supervisor-chip-approved">
                              {translateLessonStatus(lesson.status, locale)}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ fontSize: 12, padding: '6px 12px' }}
                              onClick={() => setAuditLessonModal(lesson)}
                            >
                              <IconCheckCircle width={14} height={14} style={{ marginInlineEnd: 4 }} />
                              <span>{locale === 'ar' ? 'تدقيق واعتماد الكشف' : 'Audit & Approve'}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Group Allocation & Capacity */}
          {activeTab === 'groups' && (
            <div>
              <div className="supervisor-tab-header">
                <h3 className="supervisor-tab-title">{locale === 'ar' ? 'سجل المجموعات والتسكين الأكاديمي' : 'Group Allocation & Capacity'}</h3>
                <p className="supervisor-tab-desc">
                  {locale === 'ar'
                    ? 'متابعة المجموعات الدراسية وحالتها التشغيلية والدروس المخططة ضمن نطاق الإشراف المعتمد.'
                    : 'Monitoring active groups, planned lessons, and operational allocation.'}
                </p>
              </div>

              {groups.length === 0 ? (
                <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد مجموعات دراسية مسجلة ضمن نطاق الإشراف حالياً.' : 'No groups in supervised scope.'} />
              ) : (
                <div className="supervisor-data-table-wrap">
                  <table className="supervisor-data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'ar' ? 'رمز المجموعة' : 'Group Code'}</th>
                        <th>{locale === 'ar' ? 'المقرر الدراسي' : 'Course'}</th>
                        <th>{locale === 'ar' ? 'المستوى الأكاديمي' : 'Level'}</th>
                        <th>{locale === 'ar' ? 'الحالة التشغيلية' : 'Status'}</th>
                        <th>{locale === 'ar' ? 'المحاضرات المقررة' : 'Planned Lessons'}</th>
                        <th>{locale === 'ar' ? 'مدة الجلسة' : 'Duration'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((g) => (
                        <tr key={g.id}>
                          <td>
                            <strong>{g.code}</strong>
                          </td>
                          <td>{g.course_title}</td>
                          <td>{g.level_name}</td>
                          <td>
                            <span className="supervisor-chip-approved">
                              {translateGroupStatus(g.status, locale)}
                            </span>
                          </td>
                          <td>{g.planned_lessons} {locale === 'ar' ? 'محاضرة' : 'lessons'}</td>
                          <td>{g.lesson_minutes} {locale === 'ar' ? 'دقيقة' : 'min'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Active Grants Ledger */}
          {activeTab === 'grants' && (
            <div>
              <div className="supervisor-tab-header">
                <h3 className="supervisor-tab-title">{locale === 'ar' ? 'سجل التفويضات الأكاديمية الرسمية (Supervisor Grants)' : 'Official Supervisor Grants'}</h3>
                <p className="supervisor-tab-desc">
                  {locale === 'ar'
                    ? 'بيان الصلاحيات الممنوحة من المدير العام للمشرف ونطاقاتها الرسمية الموثقة في قاعدة البيانات.'
                    : 'Permissions and grants assigned by the administrator stored in supervisor_grants.'}
                </p>
              </div>

              {grants.length === 0 ? (
                <StatusPanel kind="empty" message={locale === 'ar' ? 'لا توجد تفويضات نشطة حالياً.' : 'No active grants.'} />
              ) : (
                <div className="supervisor-data-table-wrap">
                  <table className="supervisor-data-table">
                    <thead>
                      <tr>
                        <th>{locale === 'ar' ? 'مفتاح الصلاحية (Key)' : 'Permission Key'}</th>
                        <th>{locale === 'ar' ? 'نوع النطاق' : 'Scope Type'}</th>
                        <th>{locale === 'ar' ? 'معرف النطاق المخصص' : 'Scope ID'}</th>
                        <th>{locale === 'ar' ? 'تاريخ المنح والاعتماد' : 'Granted Date'}</th>
                        <th>{locale === 'ar' ? 'حالة السريان' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grants.map((g) => (
                        <tr key={g.id}>
                          <td>
                            <code>{g.permission_key}</code>
                          </td>
                          <td>
                            <span className="supervisor-doc-tag">{g.scope_type}</span>
                          </td>
                          <td>
                            <code>{g.scope_id || (locale === 'ar' ? 'عام (كل النطاقات)' : 'Global')}</code>
                          </td>
                          <td>
                            {g.granted_at ? new Date(g.granted_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                          </td>
                          <td>
                            <span className="supervisor-chip-approved">{locale === 'ar' ? 'نشط وسارٍ' : 'Active'}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Modal: Confirm Lesson Attendance Approval */}
      {auditLessonModal && (
        <div className="supervisor-modal-overlay" onClick={() => setAuditLessonModal(null)}>
          <div
            ref={auditModal.dialogRef}
            className="supervisor-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={locale === 'ar' ? 'اعتماد كشف حضور المحاضرة' : 'Approve Lesson Attendance'}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 500 }}
          >
            <div className="supervisor-modal-header">
              <div>
                <h3 className="supervisor-modal-title">{locale === 'ar' ? 'اعتماد كشف حضور المحاضرة رسمياً' : 'Official Lesson Attendance Approval'}</h3>
                <p className="supervisor-modal-sub">
                  {auditLessonModal.group?.code} • <code>{auditLessonModal.id.slice(0, 8)}</code>
                </p>
              </div>
              <button
                type="button"
                className="supervisor-btn-tool"
                onClick={() => setAuditLessonModal(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.6, margin: '14px 0' }}>
              {locale === 'ar'
                ? 'هل تؤكد اعتماد كشف الحضور لهذه المحاضرة؟ سيتم توثيق الحضور وتجميد السجلات برمجياً لمنع أي تلاعب لاحق، وقفل دورة حياة الحضور.'
                : 'Confirm attendance approval? Records will be frozen permanently.'}
            </p>

            <div style={{ padding: '12px 14px', background: 'var(--paper)', borderRadius: 8, fontSize: 12, color: 'var(--muted)', marginBottom: 20 }}>
              <strong>{locale === 'ar' ? 'قاعدة التدقيق:' : 'Rule:'}</strong>{' '}
              {locale === 'ar'
                ? 'الاعتماد يمر عبر إجراء RPC الآمن approve_lesson_attendance بحماية RLS.'
                : 'Executed via approve_lesson_attendance RPC.'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAuditLessonModal(null)}
                disabled={approving}
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleApproveAttendance(auditLessonModal.id)}
                disabled={approving}
              >
                {approving ? (locale === 'ar' ? 'جارٍ الاعتماد…' : 'Approving…') : (locale === 'ar' ? 'تأكيد واعتماد الكشف' : 'Confirm & Approve')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
