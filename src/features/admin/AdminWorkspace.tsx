import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useAuth } from '../auth/AuthProvider';
import { CertificateIssuePage } from '../certificates/CertificateIssuePage';
import { AdmissionsActionManager } from '../admissions/AdmissionsActionManager';
import { ContactRequestsQueue } from '../admissions/ContactRequestsQueue';
import { AdminLinkRequestsQueue } from './AdminLinkRequestsQueue';
import { PlacementResultsQueue } from '../placement-test/PlacementResultsQueue';
import { FinanceOperationsManager } from '../finance/FinanceOperationsManager';
import { supabase } from '../../lib/supabase/client';
import { useModalTrap } from '../../hooks/useModalTrap';
import { IconCheckCircle, IconShieldCheck, IconUser, IconLogout, IconX } from '../student/icons';
import './admin.css';
import { humanizeErrorMessage } from '../../lib/errors';
import {
  invalidateOverviewCounts,
  overviewCountsAction,
  readOverviewCounts,
  writeOverviewCounts,
} from './overviewCounts';

type AdminPage =
  | 'overview'
  | 'users'
  | 'students'
  | 'admissions'
  | 'contact-requests'
  | 'placement'
  | 'courses'
  | 'groups'
  | 'finance'
  | 'certificates'
  | 'operations'
  | 'reports'
  | 'settings';

const pages: { id: AdminPage; path: string; label: string; title: string; description: string }[] = [
  { id: 'overview', path: '/admin', label: 'نظرة عامة', title: 'لوحة الإدارة', description: 'ملخص مؤشرات المنصة ومساحات العمل الإدارية.' },
  { id: 'users', path: '/admin/users', label: 'المستخدمون والصلاحيات', title: 'المستخدمون والصلاحيات', description: 'حسابات النظام والأدوار والتفويضات النشطة.' },
  { id: 'students', path: '/admin/students', label: 'الطلاب', title: 'إدارة الطلاب والتسجيلات', description: 'سجل تسجيلات الطلاب وحالة المقررات.' },
  { id: 'admissions', path: '/admin/admissions', label: 'القبول', title: 'طلبات القبول', description: 'مراجعة واعتماد طلبات التسجيل المقدمة.' },
  { id: 'contact-requests', path: '/admin/contact-requests', label: 'طلبات المكالمات', title: 'طلبات المكالمات', description: 'طلبات التواصل الأولية الواردة من صفحة طلب المكالمة.' },
  { id: 'placement', path: '/admin/placement', label: 'نتائج تحديد المستوى', title: 'نتائج تحديد المستوى', description: 'نتائج اختبار تحديد المستوى الإنجليزي والطلبات الواردة منه.' },
  { id: 'courses', path: '/admin/courses', label: 'البرامج والدورات', title: 'البرامج والدورات', description: 'كتالوج البرامج والمسارات التعليمية المعتمدة.' },
  { id: 'groups', path: '/admin/groups', label: 'المجموعات', title: 'المجموعات والتسكين', description: 'متابعة مجموعات الكورسات وقرارات التسكين والجدولة.' },
  { id: 'finance', path: '/admin/finance', label: 'المالية', title: 'الاشتراكات والاستحقاقات', description: 'إدارة مالية للمخولين فقط وفق نطاق موثوق.' },
  { id: 'certificates', path: '/admin/certificates', label: 'الشهادات', title: 'إصدار الشهادات الأكاديمية', description: 'مساحة الإدارة الحصرية لإصدار واعتماد الشهادات.' },
  { id: 'operations', path: '/admin/operations', label: 'الأعمال والأرشيف', title: 'الأعمال والأرشيف', description: 'سجل الأعمال الإدارية والعمليات المقيدة.' },
  { id: 'reports', path: '/admin/reports', label: 'التقارير', title: 'التقارير الإدارية', description: 'ملخصات تشغيلية وإحصاءات الأداء الأكاديمي.' },
  { id: 'settings', path: '/admin/settings', label: 'الإعدادات', title: 'إعدادات المنصة', description: 'حالة إعدادات المنصة والتكاملات الخدمية.' },
];

/**
 * A student's photo, on the student screen, one row at a time.
 *
 * The photo function decides who may see it — the administrator and the student
 * themselves, and nobody else — and answers a link that expires after a minute.
 * Nothing here knows or shows where the photo is stored: the link is whatever the
 * function hands back, and every other answer is a plain sentence in the page's
 * language.
 */
function StudentPhotoCell({ studentId }: { studentId: string }) {
  const { t } = useLocale();
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'refused' | 'error'>('idle');
  const [url, setUrl] = useState<string | null>(null);
  // A-4: the thumbnail is the only view of the photo a staff member gets, so it
  // opens at full size. Same access as before: whoever the function lets see it.
  const [open, setOpen] = useState(false);
  const photoModal = useModalTrap(open, () => setOpen(false));

  async function show() {
    if (!supabase) {
      setState('error');
      return;
    }
    setState('loading');
    const { data, error } = await supabase.functions.invoke('student-photo', {
      body: { action: 'view', studentId },
    });
    const link = (data as { url?: string } | null)?.url;
    if (!error && link) {
      setUrl(link);
      setState('ready');
      return;
    }
    const status = (error as { context?: { status?: number } } | null)?.context?.status ?? 0;
    setState(status === 404 ? 'empty' : status === 403 ? 'refused' : 'error');
  }

  if (state === 'ready' && url) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('عرض صورة الطالب بالحجم الكامل')}
          style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'zoom-in' }}
        >
          <img src={url} alt={t('صورة الطالب')} style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover', display: 'block' }} />
        </button>
        {open && (
          <div
            ref={photoModal.dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('صورة الطالب')}
            onClick={() => setOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.7)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: 16,
            }}
          >
            <div
              onClick={(event) => event.stopPropagation()}
              style={{ background: '#fff', borderRadius: 12, padding: 12, display: 'grid', gap: 10, maxWidth: '92vw', maxHeight: '92vh' }}
            >
              <img
                src={url}
                alt={t('صورة الطالب')}
                style={{ maxWidth: '86vw', maxHeight: '78vh', objectFit: 'contain', display: 'block' }}
              />
              <button type="button" className="button" onClick={() => setOpen(false)}>
                {t('إغلاق')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }
  if (state === 'idle') {
    return (
      <button type="button" className="button" onClick={() => void show()}>
        {t('عرض الصورة')}
      </button>
    );
  }
  if (state === 'loading') return <span>{t('جارٍ تحميل الصورة…')}</span>;
  if (state === 'empty') return <span>{t('مفيش صورة محفوظة.')}</span>;
  if (state === 'refused') return <span>{t('مش مسموح تعرض الصورة دي.')}</span>;
  return <span>{t('مش قادرين نحمّل الصورة دلوقتي.')}</span>;
}

function LiveAdminTable({
  caption,
  columns,
  rows,
  loading,
  error,
  emptyMessage,
}: {
  caption: string;
  columns: string[];
  rows: ReactNode[][];
  loading?: boolean;
  error?: string | null;
  emptyMessage?: string;
}) {
  const { t } = useLocale();
  const searchId = useId();
  const [query, setQuery] = useState('');

  if (loading) {
    return (
      <div className="admin-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="loading" message={t('جارٍ جلب البيانات الحية من قاعدة البيانات…')} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="admin-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="error" message={error} />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="admin-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="empty" message={emptyMessage || t('لا توجد سجلات مطابقة في قاعدة البيانات.')} />
      </div>
    );
  }

  const filteredRows = rows.filter((row) =>
    row.some((value) => String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase())),
  );

  return (
    <div className="admin-table-card">
      <div className="admin-table-toolbar">
        <label htmlFor={searchId}>
          {t('بحث داخل السجلات')}
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('اكتب كلمة للبحث…')}
          />
        </label>
        <span>
          {t('عدد النتائج')}: {filteredRows.length} {t('من أصل')} {rows.length}
        </span>
      </div>
      <div className="admin-table-scroll" tabIndex={0} aria-label={caption}>
        <table className="admin-table">
          <caption>{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td className="admin-table-empty" colSpan={columns.length}>
                  {t('لا توجد نتائج مطابقة لبحثك.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Overview({ counts, error }: { counts: Record<string, number> | null; error: string | null }) {
  const { t } = useLocale();

  const metrics = [
    [String(counts?.admissions ?? 0), t('طلبات القبول'), t('طلبات واردة للتسكين')],
    [String(counts?.enrollments ?? 0), t('تسجيلات الطلاب'), t('سجلات أكاديمية معتمدة')],
    [String(counts?.courses ?? 0), t('المقررات والبرامج'), t('كتالوج البرامج المعتمد')],
    [String(counts?.profiles ?? 0), t('حسابات المستخدمين'), t('حسابات موثقة بالمنصة')],
    [String(counts?.groups ?? 0), t('المجموعات الصفية'), t('مجموعات دراسية نشطة')],
    [String(counts?.payments ?? 0), t('العمليات المالية'), t('مدفوعات وإيصالات مسجلة')],
  ];

  return (
    <>
      {error && <StatusPanel kind="error" message={error} />}
      <div className="admin-stats">
        {metrics.map(([value, label, note]) => (
          <article className="program-card admin-stat" key={label}>
            <span className="admin-stat-value">{value}</span>
            <h3>{label}</h3>
            <p>{note}</p>
          </article>
        ))}
      </div>
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('حالة الربط والبيانات')}</p>
          <h3>{t('اتصال حي بقاعدة البيانات')}</h3>
          <p>{t('جميع الأرقام في هذه اللوحة تُقرأ مباشرة من قاعدة البيانات وتخضع لسياسات حماية الصفوف المعتمدة.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الأمان وتفويض الخادم')}</p>
          <h3>{t('صلاحيات مقيدة وتدقيق')}</h3>
          <p>{t('العمليات الحساسة تمر حصراً عبر إجراءات خادم معتمدة لمنع التلاعب وتجميد السجلات المعتمدة.')}</p>
        </article>
      </div>
    </>
  );
}

interface SupervisorGrantRecord {
  id: string;
  supervisor_id: string;
  permission_key: string;
  scope_type: string;
  scope_id: string | null;
  granted_at: string;
  revoked_at: string | null;
}

interface UserProfileRecord {
  id: string;
  display_name: string | null;
  preferred_locale: string | null;
  created_at: string | null;
  roles: string[];
  grants: SupervisorGrantRecord[];
}

const SUPERVISOR_GRANTS_CATALOG = [
  {
    key: 'admissions.review',
    title: 'مراجعة طلبات القبول والتسجيل',
    description: 'فحص وقبول ورفض وإحالة طلبات التقديم على المنصة.',
    defaultScope: 'admissions',
  },
  {
    key: 'groups.view',
    title: 'استعراض بيانات المجموعات',
    description: 'الاطلاع على المجموعات الصفية وقوائم الطلاب.',
    defaultScope: 'all',
  },
  {
    key: 'groups.manage',
    title: 'إدارة المجموعات والجداول',
    description: 'إنشاء وتعديل المجموعات وتسكين الطلاب وضبط الجداول.',
    defaultScope: 'all',
  },
  {
    key: 'students.view',
    title: 'استعراض بيانات الطلاب',
    description: 'الاطلاع على حسابات الطلاب وتسجيلاتهم وأعضاء مجموعاتهم ضمن النطاق الممنوح. النطاق على مجموعة يعرض الطلاب المسكَّنين فيها فقط.',
    defaultScope: 'all',
  },
  {
    key: 'enrollments.view',
    title: 'استعراض تسجيلات الطلاب',
    description: 'الاطلاع على تسجيلات الطلاب في الكورسات وحالتها.',
    defaultScope: 'all',
  },
  {
    key: 'enrollments.manage',
    title: 'إدارة تسجيلات الطلاب',
    description: 'تسجيل حساب طالب قائم في كورس وتعديل حالة التسجيل (نشط/موقوف/منسحب/مكتمل).',
    defaultScope: 'all',
  },
  {
    key: 'trainers.view',
    title: 'استعراض بيانات المدربين',
    description: 'الاطلاع على ملفات المدربين وجداول محاضراتهم.',
    defaultScope: 'all',
  },
  {
    key: 'trainers.manage',
    title: 'إضافة مدربين للحسابات',
    description: 'منح دور المدرب لحساب قائم (لا يمنح المشرف نفسه دورًا ولا ينشئ حسابات دخول).',
    defaultScope: 'all',
  },
  {
    key: 'attendance.approve',
    title: 'اعتماد حضور المحاضرات',
    description: 'اعتماد وتوثيق كشوف الحضور داخل نطاق الكورس أو المجموعة الممنوح.',
    defaultScope: 'all',
  },
  {
    key: 'courses.manage',
    title: 'إنشاء الكورسات',
    description: 'إنشاء كورس جديد وإتاحته للمجموعات، دون إدارة صلاحيات المستخدمين.',
    defaultScope: 'all',
  },
  {
    key: 'courses.view',
    title: 'استعراض الكورسات',
    description: 'الاطلاع على كل الكورسات المنشورة وغير المنشورة لاختيار الكورس المناسب.',
    defaultScope: 'all',
  },
  {
    key: 'finance.view',
    title: 'استعراض السجلات المالية',
    description: 'الاطلاع على الاشتراكات والاستحقاقات ومدفوعات الطلاب.',
    defaultScope: 'all',
  },
  {
    key: 'finance.manage',
    title: 'إدارة الشؤون والتحصيلات المالية',
    description: 'إنشاء الاشتراكات اليدوية وإدارة المدفوعات والحجب المالي.',
    defaultScope: 'all',
  },
  {
    key: 'operations.view',
    title: 'استعراض سجل العمليات والتدقيق',
    description: 'الاطلاع على سجل التدقيق لمراقبة نزاهة النظام التشغيلي.',
    defaultScope: 'all',
  },
  {
    key: 'archive.view',
    title: 'استعراض سجلات الأرشيف',
    description: 'الاطلاع على المقررات والمجموعات المؤرشفة تاريخياً.',
    defaultScope: 'all',
  },
  {
    key: 'reports.view',
    title: 'استعراض وتوليد التقارير',
    description: 'الاطلاع على مؤشرات الأداء والتقارير الأكاديمية.',
    defaultScope: 'all',
  },
  {
    key: 'permissions.view',
    title: 'استعراض مصفوفة الصلاحيات',
    description: 'الاطلاع على مصفوفة الصلاحيات والأذونات الممنوحة.',
    defaultScope: 'all',
  },
];

// Allowed scope types per approved grant key. The admin may grant the whole
// key globally ("all") or restrict it to one course, group, trainer, or the
// admissions queue. Keys that operate on global objects (courses, trainer
// roles) only accept "all" because a narrower scope would not match the
// server-side check.
const SUPERVISOR_GRANT_SCOPES: Record<string, string[]> = {
  'admissions.review': ['admissions'],
  'groups.view': ['all', 'course', 'group'],
  'groups.manage': ['all', 'course', 'group'],
  'students.view': ['all', 'course', 'group'],
  'enrollments.view': ['all', 'course', 'group'],
  'enrollments.manage': ['all', 'course', 'group'],
  'trainers.view': ['all', 'trainer'],
  'trainers.manage': ['all'],
  'attendance.approve': ['all', 'course', 'group'],
  'courses.manage': ['all'],
  'courses.view': ['all'],
  'finance.view': ['all', 'course'],
  'finance.manage': ['all', 'course'],
  'operations.view': ['all'],
  'archive.view': ['all'],
  'reports.view': ['all'],
  'permissions.view': ['all'],
};

const SCOPE_LABELS: Record<string, string> = {
  all: 'كل النطاقات (عام)',
  course: 'كورس محدد',
  group: 'مجموعة محددة',
  trainer: 'مدرب محدد',
  admissions: 'طلبات القبول',
};

function scopeNeedsId(scopeType: string) {
  return scopeType === 'course' || scopeType === 'group' || scopeType === 'trainer';
}

function getRoleBadge(role: string, t: (s: string) => string) {
  switch (role) {
    case 'admin':
      return <span key={role} className="badge badge-warn">{t('مدير نظام')}</span>;
    case 'supervisor':
      return <span key={role} className="badge badge-blue">{t('مشرف أكاديمي')}</span>;
    case 'trainer':
      return <span key={role} className="badge badge-success">{t('مدرب')}</span>;
    case 'student':
      return <span key={role} className="badge badge-neutral">{t('طالب')}</span>;
    case 'guardian':
      return <span key={role} className="badge badge-neutral">{t('ولي أمر')}</span>;
    default:
      return <span key={role} className="badge badge-neutral">{role}</span>;
  }
}

function UsersPage() {
  const { t, locale } = useLocale();
  const searchId = useId();
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfileRecord | null>(null);
  const [roleToAssign, setRoleToAssign] = useState('trainer');
  const [modalNotice, setModalNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [processing, setProcessing] = useState(false);

  // Scope editor: a grant can be global or restricted to a concrete course,
  // group, trainer, or the admissions queue.
  const [grantDraft, setGrantDraft] = useState<{ key: string; scopeType: string; scopeId: string } | null>(null);
  const [scopeCourses, setScopeCourses] = useState<{ id: string; title: string }[]>([]);
  const [scopeGroups, setScopeGroups] = useState<{ id: string; code: string; course_id: string }[]>([]);
  const [scopeTrainers, setScopeTrainers] = useState<{ id: string; display_name: string }[]>([]);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const userRolesModal = useModalTrap(Boolean(selectedUser), () => setSelectedUser(null));

  async function loadData() {
    if (!supabase) return;
    try {
      setLoading(true);
      setError(null);
      const [pRes, rRes, gRes] = await Promise.all([
        supabase.from('profiles').select('id, display_name, preferred_locale, created_at'),
        supabase.from('user_roles').select('user_id, role, granted_at, revoked_at'),
        supabase.from('supervisor_grants').select('id, supervisor_id, permission_key, scope_type, scope_id, granted_at, revoked_at'),
      ]);

      if (pRes.error) throw pRes.error;
      if (rRes.error) throw rRes.error;

      const [coursesRes, groupsRes] = await Promise.all([
        supabase.from('courses').select('id, title').order('title'),
        supabase.from('groups').select('id, code, course_id').order('code'),
      ]);
      if (coursesRes.error) throw coursesRes.error;
      if (groupsRes.error) throw groupsRes.error;
      setScopeCourses(coursesRes.data ?? []);
      setScopeGroups(groupsRes.data ?? []);

      const profileById = new Map((pRes.data ?? []).map((p) => [p.id, p]));
      const trainerIds = (rRes.data ?? [])
        .filter((r) => r.role === 'trainer' && !r.revoked_at)
        .map((r) => r.user_id);
      setScopeTrainers(
        trainerIds.map((id) => ({
          id,
          display_name: profileById.get(id)?.display_name ?? id.slice(0, 8),
        })),
      );

      const roleMap = new Map<string, string[]>();
      for (const r of rRes.data ?? []) {
        if (!r.revoked_at) {
          const list = roleMap.get(r.user_id) ?? [];
          list.push(r.role);
          roleMap.set(r.user_id, list);
        }
      }

      const grantMap = new Map<string, SupervisorGrantRecord[]>();
      for (const g of gRes.data ?? []) {
        if (!g.revoked_at) {
          const list = grantMap.get(g.supervisor_id) ?? [];
          list.push(g);
          grantMap.set(g.supervisor_id, list);
        }
      }

      const userList: UserProfileRecord[] = (pRes.data ?? []).map((p) => ({
        id: p.id,
        display_name: p.display_name,
        preferred_locale: p.preferred_locale,
        created_at: p.created_at,
        roles: roleMap.get(p.id) ?? [],
        grants: grantMap.get(p.id) ?? [],
      }));

      setUsers(userList);
      if (selectedUser) {
        const updated = userList.find((u) => u.id === selectedUser.id);
        if (updated) setSelectedUser(updated);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleAssignRole() {
    if (!supabase || !selectedUser) return;
    setProcessing(true);
    setModalNotice(null);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_assign_role', {
        p_user_id: selectedUser.id,
        p_role: roleToAssign,
      });
      if (rpcErr) throw rpcErr;
      setModalNotice({
        kind: 'success',
        message: locale === 'ar' ? `تم إسناد الدور (${roleToAssign}) بنجاح للمستخدم.` : `Role (${roleToAssign}) successfully assigned.`,
      });
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  async function handleRevokeRole(role: string) {
    if (!supabase || !selectedUser) return;
    setProcessing(true);
    setModalNotice(null);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_revoke_role', {
        p_user_id: selectedUser.id,
        p_role: role,
      });
      if (rpcErr) throw rpcErr;
      setModalNotice({
        kind: 'success',
        message: locale === 'ar' ? `تم سحب الدور (${role}) بنجاح من المستخدم.` : `Role (${role}) successfully revoked.`,
      });
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  async function handleGrantSupervisorPermission(grantKey: string, scopeType: string, scopeId: string | null) {
    if (!supabase || !selectedUser) return;
    if (scopeNeedsId(scopeType) && !scopeId) {
      setModalNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'اختر النطاق المحدد (كورس/مجموعة/مدرب) قبل منح الإذن.'
            : 'Choose the concrete scope (course/group/trainer) before granting.',
      });
      return;
    }
    setProcessing(true);
    setModalNotice(null);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_grant_supervisor_permission', {
        p_supervisor_id: selectedUser.id,
        p_permission_key: grantKey,
        p_scope_type: scopeType,
        p_scope_id: scopeNeedsId(scopeType) ? scopeId : null,
      });
      if (rpcErr) throw rpcErr;
      setModalNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم منح الإذن (${grantKey}) بنطاق (${SCOPE_LABELS[scopeType] ?? scopeType}).`
            : `Permission (${grantKey}) granted with scope (${scopeType}).`,
      });
      setGrantDraft(null);
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  async function handleRevokeSupervisorPermission(grantId: string) {
    if (!supabase || !selectedUser) return;
    setProcessing(true);
    setModalNotice(null);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_revoke_supervisor_permission', {
        p_grant_id: grantId,
      });
      if (rpcErr) throw rpcErr;
      setModalNotice({
        kind: 'success',
        message: locale === 'ar' ? 'تم سحب الإذن بنجاح من المشرف.' : 'Permission successfully revoked.',
      });
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  // "Full supervisor permissions" = every approved catalog key, granted one by
  // one through the same admin-only RPC. This is not admin-equivalent access.
  async function handleGrantAllSupervisorPermissions() {
    if (!supabase || !selectedUser) return;
    setProcessing(true);
    setModalNotice(null);
    try {
      const missing = SUPERVISOR_GRANTS_CATALOG.filter(
        (item) =>
          !selectedUser.grants.some(
            (grant) =>
              grant.permission_key === item.key &&
              grant.scope_type === item.defaultScope &&
              grant.scope_id === null,
          ),
      );
      if (missing.length === 0) {
        setModalNotice({
          kind: 'success',
          message: locale === 'ar' ? 'كل الصلاحيات المعتمدة ممنوحة بالفعل.' : 'All approved permissions are already granted.',
        });
        return;
      }
      for (const item of missing) {
        const { error: rpcErr } = await supabase.rpc('admin_grant_supervisor_permission', {
          p_supervisor_id: selectedUser.id,
          p_permission_key: item.key,
          p_scope_type: item.defaultScope,
          p_scope_id: null,
        });
        if (rpcErr) throw new Error(`${item.key}: ${rpcErr.message}`);
      }
      setModalNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم منح ${missing.length} صلاحية معتمدة للمشرف.`
            : `Granted ${missing.length} approved permissions to the supervisor.`,
      });
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  async function handleRevokeAllSupervisorPermissions() {
    if (!supabase || !selectedUser) return;
    setProcessing(true);
    setModalNotice(null);
    try {
      const grants = selectedUser.grants;
      if (grants.length === 0) {
        setModalNotice({
          kind: 'success',
          message: locale === 'ar' ? 'لا توجد صلاحيات نشطة لسحبها.' : 'No active permissions to revoke.',
        });
        return;
      }
      for (const grant of grants) {
        const { error: rpcErr } = await supabase.rpc('admin_revoke_supervisor_permission', {
          p_grant_id: grant.id,
        });
        if (rpcErr) throw new Error(`${grant.permission_key}: ${rpcErr.message}`);
      }
      setModalNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم سحب ${grants.length} صلاحية من المشرف.`
            : `Revoked ${grants.length} permissions from the supervisor.`,
      });
      await loadData();
    } catch (err: unknown) {
      setModalNotice({ kind: 'error', message: humanizeErrorMessage(err) });
    } finally {
      setProcessing(false);
    }
  }

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    const nameMatch = (u.display_name || '').toLowerCase().includes(q);
    const idMatch = u.id.toLowerCase().includes(q);
    const roleMatch = u.roles.some((r) => r.toLowerCase().includes(q));
    return nameMatch || idMatch || roleMatch;
  });

  return (
    <>
      <div className="admin-action-bar">
        <div>
          <h3>{t('إدارة المستخدمين والصلاحيات وحزم المشرفين')}</h3>
          <p>{t('تعيين الأدوار الأكاديمية وإدارة مصفوفة أذونات المشرفين المعتمدة وفقاً للائحة الحوكمة.')}</p>
        </div>
      </div>

      {loading && <StatusPanel kind="loading" message={t('جارٍ جلب سجلات المستخدمين والصلاحيات…')} />}
      {error && <StatusPanel kind="error" message={error} />}

      {!loading && !error && (
        <div className="admin-table-card">
          <div className="admin-table-toolbar">
            <label htmlFor={searchId}>
              {t('بحث داخل المستخدمين')}
              <input
                id={searchId}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('اكتب اسماً، دوراً، أو معرفاً…')}
              />
            </label>
            <span>
              {t('عدد النتائج')}: {filteredUsers.length} {t('من أصل')} {users.length}
            </span>
          </div>
          <div className="admin-table-scroll" tabIndex={0} aria-label={t('المستخدمون والصلاحيات')}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('المستخدم')}</th>
                  <th>{t('الأدوار الأكاديمية')}</th>
                  <th>{t('أذونات المشرف')}</th>
                  <th>{t('اللغة')}</th>
                  <th>{t('تاريخ الإنشاء')}</th>
                  <th>{t('إجراءات')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSupervisor = u.roles.includes('supervisor');
                  return (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.display_name || t('بدون اسم')}</strong>
                        <br />
                        <code style={{ fontSize: 11, color: 'var(--muted)' }}>{u.id.slice(0, 8)}</code>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {u.roles.length > 0 ? (
                            u.roles.map((r) => getRoleBadge(r, t))
                          ) : (
                            <span className="badge badge-neutral">{t('مستخدم مسجل')}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        {isSupervisor ? (
                          <span className="badge badge-blue">
                            {new Set(u.grants.map((g) => g.permission_key)).size} / {SUPERVISOR_GRANTS_CATALOG.length} {t('أذونات نشطة')}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--muted)' }}>—</span>
                        )}
                      </td>
                      <td>{u.preferred_locale?.toUpperCase() || 'AR'}</td>
                      <td>
                        {u.created_at
                          ? new Date(u.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US')
                          : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setSelectedUser(u);
                            setModalNotice(null);
                            setGrantDraft(null);
                          }}
                        >
                          {t('إدارة الأدوار والأذونات')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td className="admin-table-empty" colSpan={6}>
                      {t('لا توجد نتائج مطابقة لبحثك.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Dialog for Roles & Supervisor Grants */}
      {selectedUser && (
        <div className="admin-modal-overlay" onClick={() => setSelectedUser(null)}>
          <div
            ref={userRolesModal.dialogRef}
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t('إدارة أدوار وصلاحيات المستخدم')}
            style={{ maxWidth: 620 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <h3>{t('إدارة أدوار وصلاحيات المستخدم')}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  {selectedUser.display_name || selectedUser.id} (<code>{selectedUser.id.slice(0, 8)}</code>)
                </p>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedUser(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {modalNotice && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel kind={modalNotice.kind} message={modalNotice.message} />
              </div>
            )}

            {/* Section 1: Roles Management */}
            <div style={{ marginBottom: 22, paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 15 }}>{t('الأدوار الأكاديمية والتشغيلية الممنوحة')}</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {selectedUser.roles.length > 0 ? (
                  selectedUser.roles.map((r) => (
                    <div
                      key={r}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '4px 10px',
                        borderRadius: 8,
                        background: 'var(--paper)',
                        border: '1px solid var(--line)',
                      }}
                    >
                      {getRoleBadge(r, t)}
                      <button
                        type="button"
                        disabled={processing}
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 6px', fontSize: 10, minHeight: 28 }}
                        onClick={() => handleRevokeRole(r)}
                      >
                        {t('سحب')}
                      </button>
                    </div>
                  ))
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                    {t('لا توجد أدوار مخصصة لهذا الحساب حتى الآن.')}
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <select
                  value={roleToAssign}
                  onChange={(e) => setRoleToAssign(e.target.value)}
                  disabled={processing}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--line)',
                    fontSize: 13,
                    flex: 1,
                  }}
                >
                  <option value="student">{t('طالب (student)')}</option>
                  <option value="guardian">{t('ولي أمر (guardian)')}</option>
                  <option value="trainer">{t('مدرب أكاديمي (trainer)')}</option>
                  <option value="supervisor">{t('مشرف أكاديمي (supervisor)')}</option>
                  <option value="admin">{t('مدير نظام (admin)')}</option>
                </select>
                <button
                  type="button"
                  disabled={processing}
                  className="btn btn-primary btn-sm"
                  onClick={handleAssignRole}
                >
                  {t('+ إسناد الدور')}
                </button>
              </div>
            </div>

            {/* Section 2: Supervisor Grants Checklist */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <h4 style={{ margin: 0, fontSize: 15 }}>{t('مصفوفة أذونات المشرفين المعتمدة')}</h4>
                <span className="badge badge-blue">
                  {new Set(selectedUser.grants.map((g) => g.permission_key)).size} / {SUPERVISOR_GRANTS_CATALOG.length} {t('مفعل')}
                </span>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--muted)' }}>
                {t(
                  'وفقاً للائحة الحوكمة، يتطلب كل إجراء خادمي إذنًا محددًا ونطاقًا ساريًا.',
                )}
              </p>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <button
                  type="button"
                  disabled={processing}
                  className="btn btn-success btn-sm"
                  onClick={handleGrantAllSupervisorPermissions}
                >
                  {locale === 'ar' ? 'منح كل الصلاحيات المعتمدة' : 'Grant all approved permissions'}
                </button>
                <button
                  type="button"
                  disabled={processing || selectedUser.grants.length === 0}
                  className="btn btn-danger btn-sm"
                  onClick={handleRevokeAllSupervisorPermissions}
                >
                  {locale === 'ar' ? 'سحب كل الصلاحيات' : 'Revoke all permissions'}
                </button>
              </div>

              <div style={{ display: 'grid', gap: 8, maxHeight: 340, overflowY: 'auto', paddingInlineEnd: 4 }}>
                {SUPERVISOR_GRANTS_CATALOG.map((item) => {
                  const activeGrants = selectedUser.grants.filter((g) => g.permission_key === item.key);
                  const allowedScopes = SUPERVISOR_GRANT_SCOPES[item.key] ?? ['all'];
                  const draft = grantDraft?.key === item.key ? grantDraft : null;
                  const scopeOptions =
                    draft?.scopeType === 'course'
                      ? scopeCourses.map((c) => ({ value: c.id, label: c.title }))
                      : draft?.scopeType === 'group'
                        ? scopeGroups.map((g) => ({
                            value: g.id,
                            label: `${g.code} — ${scopeCourses.find((c) => c.id === g.course_id)?.title ?? ''}`,
                          }))
                        : draft?.scopeType === 'trainer'
                          ? scopeTrainers.map((tr) => ({ value: tr.id, label: tr.display_name }))
                          : [];

                  return (
                    <div key={item.key} className="admin-grant-item">
                      <div style={{ flex: 1, marginInlineEnd: 12 }}>
                        <span>{t(item.title)}</span>
                        <small>{t(item.description)}</small>
                        <code style={{ fontSize: 10, color: 'var(--muted)' }}>{item.key}</code>
                      </div>
                      <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                        {activeGrants.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {activeGrants.map((grant) => (
                              <span
                                key={grant.id}
                                className="badge badge-success"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                              >
                                {SCOPE_LABELS[grant.scope_type] ?? grant.scope_type}
                                {grant.scope_id ? ` · ${grant.scope_id.slice(0, 8)}` : ''}
                                <button
                                  type="button"
                                  disabled={processing}
                                  onClick={() => handleRevokeSupervisorPermission(grant.id)}
                                  aria-label={`${t('سحب')} ${item.key}`}
                                  style={{ border: 0, background: 'transparent', cursor: 'pointer', color: 'inherit', fontWeight: 700, padding: 0 }}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        {draft ? (
                          <div style={{ display: 'grid', gap: 6, minWidth: 220 }}>
                            <select
                              value={draft.scopeType}
                              disabled={processing}
                              onChange={(e) =>
                                setGrantDraft({ key: item.key, scopeType: e.target.value, scopeId: '' })
                              }
                              style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 12 }}
                              aria-label={t('نوع النطاق')}
                            >
                              {allowedScopes.map((scope) => (
                                <option key={scope} value={scope}>
                                  {SCOPE_LABELS[scope] ?? scope}
                                </option>
                              ))}
                            </select>
                            {scopeNeedsId(draft.scopeType) && (
                              <select
                                value={draft.scopeId}
                                disabled={processing}
                                onChange={(e) =>
                                  setGrantDraft({ ...draft, scopeId: e.target.value })
                                }
                                style={{ padding: '5px 8px', borderRadius: 8, border: '1px solid var(--line)', fontSize: 12 }}
                                aria-label={t('النطاق المحدد')}
                              >
                                <option value="">{t('اختر النطاق…')}</option>
                                {scopeOptions.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            )}
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                disabled={
                                  processing || (scopeNeedsId(draft.scopeType) && !draft.scopeId)
                                }
                                className="btn btn-success btn-sm"
                                onClick={() =>
                                  handleGrantSupervisorPermission(item.key, draft.scopeType, draft.scopeId)
                                }
                              >
                                {t('تأكيد المنح')}
                              </button>
                              <button
                                type="button"
                                disabled={processing}
                                className="btn btn-secondary btn-sm"
                                onClick={() => setGrantDraft(null)}
                              >
                                {t('إلغاء')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={processing}
                            className="btn btn-success btn-sm"
                            onClick={() =>
                              setGrantDraft({
                                key: item.key,
                                scopeType: allowedScopes.includes('all') ? 'all' : allowedScopes[0],
                                scopeId: '',
                              })
                            }
                          >
                            + {activeGrants.length > 0 ? t('إضافة نطاق') : t('منح الإذن')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ marginTop: 20, textAlign: 'end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedUser(null)}
              >
                {t('إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StudentsPage() {
  const { t, locale } = useLocale();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<(string | number)[][]>([]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      try {
        if (!supabase) return;
        const [eRes, pRes] = await Promise.all([
          supabase.from('enrollments').select('id, student_id, status, started_at, course:courses(title)'),
          supabase.from('profiles').select('id, display_name'),
        ]);

        if (cancelled) return;
        if (eRes.error) throw eRes.error;
        if (pRes.error) throw pRes.error;

        const profMap = new Map((pRes.data ?? []).map((p) => [p.id, p.display_name]));

        const formatted = (eRes.data ?? []).map((e: any) => [
          profMap.get(e.student_id) || e.student_id.slice(0, 8),
          e.course?.title || t('كورس عام'),
          e.status || '—',
          e.started_at ? new Date(e.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
          <StudentPhotoCell key={e.student_id} studentId={e.student_id} />,
        ]);

        setRows(formatted);
      } catch (e: any) {
        if (!cancelled) setError(e.message || String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [t, locale]);

  return (
    <>
      <LiveAdminTable
        caption={t('سجل الطلاب والتسجيلات')}
        columns={[t('الطالب'), t('المقرر'), t('حالة التسجيل'), t('تاريخ البدء'), t('صورة الطالب')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد تسجيلات طلاب حالياً.')}
      />
    </>
  );
}

function AdmissionsPage() {
  return <AdmissionsActionManager />;
}

interface ProgramOption {
  id: string;
  title: string;
  slug: string;
}

interface CourseItemRecord {
  id: string;
  title: string;
  slug: string;
  mode: string;
  published: boolean;
  program?: { id: string; title: string } | null;
}

function CoursesPage() {
  const { t, locale } = useLocale();
  const searchId = useId();
  const [courses, setCourses] = useState<CourseItemRecord[]>([]);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Modal create state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalTitle, setModalTitle] = useState('');
  const [modalSlug, setModalSlug] = useState('');
  const [modalProgramId, setModalProgramId] = useState('');
  const [modalMode, setModalMode] = useState<'approval_required' | 'free'>('approval_required');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const createCourseModal = useModalTrap(showCreateModal, () => setShowCreateModal(false));

  async function loadData() {
    if (!supabase) return;
    try {
      setLoading(true);
      setError(null);
      const [cRes, pRes] = await Promise.all([
        supabase
          .from('courses')
          .select('id, title, mode, published, slug, program:programs(id, title)')
          .order('title'),
        supabase
          .from('programs')
          .select('id, title, slug')
          .order('title'),
      ]);

      if (cRes.error) throw cRes.error;
      if (pRes.error) throw pRes.error;

      setCourses(
        (cRes.data ?? []).map((c: any) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          mode: c.mode,
          published: c.published,
          program: Array.isArray(c.program) ? c.program[0] : c.program,
        }))
      );
      setPrograms(pRes.data ?? []);
      if (pRes.data && pRes.data.length > 0 && !modalProgramId) {
        setModalProgramId(pRes.data[0].id);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleCreateCourse(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!modalTitle.trim()) {
      setModalError(locale === 'ar' ? 'يرجى إدخال عنوان المقرر.' : 'Please enter the course title.');
      return;
    }
    const cleanSlug = (modalSlug.trim() || modalTitle.trim().toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-')).toLowerCase();

    setSubmitting(true);
    setModalError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('create_course', {
        p_title: modalTitle.trim(),
        p_slug: cleanSlug,
        p_program_id: modalProgramId || null,
        p_mode: modalMode,
      });

      if (rpcErr) throw rpcErr;

      invalidateOverviewCounts();
      setActionNotice({
        kind: 'success',
        message: locale === 'ar' ? `تم إنشاء المقرر (${modalTitle}) بنجاح وتفعيله بالكتالوج.` : `Course (${modalTitle}) created successfully.`,
      });
      setShowCreateModal(false);
      setModalTitle('');
      setModalSlug('');
      await loadData();
    } catch (err: unknown) {
      setModalError(humanizeErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const filteredCourses = courses.filter((c) => {
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      (c.program?.title || '').toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div className="admin-action-bar">
        <div>
          <h3>{t('كتالوج المقررات والدورات الأكاديمية')}</h3>
          <p>{t('إدارة المقررات الدراسية وإضافة دورات جديدة للمسارات التكنولوجية المعتمدة.')}</p>
        </div>
        <div className="admin-action-buttons">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowCreateModal(true);
              setModalError(null);
            }}
          >
            + {t('إضافة مقرر دراسي جديد')}
          </button>
        </div>
      </div>

      {actionNotice && (
        <div style={{ marginBottom: 16 }}>
          <StatusPanel kind={actionNotice.kind} message={actionNotice.message} />
        </div>
      )}

      {loading && <StatusPanel kind="loading" message={t('جارٍ جلب كتالوج المقررات من قاعدة البيانات…')} />}
      {error && <StatusPanel kind="error" message={error} />}

      {!loading && !error && (
        <div className="admin-table-card">
          <div className="admin-table-toolbar">
            <label htmlFor={searchId}>
              {t('بحث داخل المقررات')}
              <input
                id={searchId}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('اكتب اسم المقرر أو معرفه…')}
              />
            </label>
            <span>
              {t('عدد النتائج')}: {filteredCourses.length} {t('من أصل')} {courses.length}
            </span>
          </div>

          <div className="admin-table-scroll" tabIndex={0} aria-label={t('كتالوج المقررات')}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('المقرر الدراسي')}</th>
                  <th>{t('البرنامج / المسار')}</th>
                  <th>{t('نمط التدريس')}</th>
                  <th>{t('حالة النشر')}</th>
                  <th>{t('المعرف المختصر (Slug)')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredCourses.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.title}</strong>
                      <br />
                      <code style={{ fontSize: 11, color: 'var(--muted)' }}>{c.id.slice(0, 8)}</code>
                    </td>
                    <td>{c.program?.title || t('مسار عام')}</td>
                    <td>
                      <span className="badge badge-blue">
                        {c.mode === 'approval_required' ? t('يتطلب موافقة القبول') : t('تسجيل مفتوح')}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${c.published ? 'badge-success' : 'badge-warn'}`}>
                        {c.published ? t('منشور معتمد') : t('مسودة')}
                      </span>
                    </td>
                    <td>
                      <code>{c.slug}</code>
                    </td>
                  </tr>
                ))}
                {filteredCourses.length === 0 && (
                  <tr>
                    <td className="admin-table-empty" colSpan={5}>
                      {t('لا توجد مقررات مطابقة للبحث.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create Course */}
      {showCreateModal && (
        <div className="admin-modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div
            ref={createCourseModal.dialogRef}
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t('إضافة مقرر دراسي جديد')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <h3>{t('إضافة مقرر دراسي جديد')}</h3>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setShowCreateModal(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {modalError && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel kind="error" message={modalError} />
              </div>
            )}

            <form onSubmit={handleCreateCourse}>
              <div className="admin-form-group">
                <label>{t('عنوان المقرر الأكاديمي')} *</label>
                <input
                  type="text"
                  required
                  value={modalTitle}
                  onChange={(e) => {
                    setModalTitle(e.target.value);
                    if (!modalSlug) {
                      setModalSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-'));
                    }
                  }}
                  placeholder={t('مثال: الذكاء الاصطناعي وتطبيقاته للناشئين')}
                />
              </div>

              <div className="admin-form-group">
                <label>{t('المعرف المختصر (Slug)')} *</label>
                <input
                  type="text"
                  required
                  value={modalSlug}
                  onChange={(e) => setModalSlug(e.target.value)}
                  placeholder={t('مثال: ai-juniors-level-1')}
                />
              </div>

              <div className="admin-form-group">
                <label>{t('البرنامج الأكاديمي التابع له')} *</label>
                <select
                  value={modalProgramId}
                  onChange={(e) => setModalProgramId(e.target.value)}
                  required
                >
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-form-group">
                <label>{t('سياسة القبول')} *</label>
                <select
                  value={modalMode}
                  onChange={(e) => setModalMode(e.target.value as 'approval_required' | 'free')}
                >
                  <option value="approval_required">{t('يتطلب موافقة على طلب القبول (Approval Required)')}</option>
                  <option value="free">{t('تسجيل مفتوح مجاني (Free)')}</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                  disabled={submitting}
                >
                  {t('إلغاء')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? t('جارٍ الإنشاء…') : t('إنشاء المقرر وتفعيله')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

interface GroupItemRecord {
  id: string;
  code: string;
  level_name: string;
  status: string;
  planned_lessons: number;
  lesson_minutes: number;
  course_id: string;
  course?: { id: string; title: string } | null;
  assigned_trainer?: {
    assignment_id: string;
    trainer_id: string;
    name: string;
    subject: string;
  } | null;
}

function GroupsPage() {
  const { t, locale } = useLocale();
  const searchId = useId();
  const [groups, setGroups] = useState<GroupItemRecord[]>([]);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [trainers, setTrainers] = useState<{ id: string; display_name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Modal 1: Create Group
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createCourseId, setCreateCourseId] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createLevelName, setCreateLevelName] = useState('');
  const [createPlannedLessons, setCreatePlannedLessons] = useState(12);
  const [createLessonMinutes, setCreateLessonMinutes] = useState(60);
  const [createStatus, setCreateStatus] = useState<'open' | 'in_progress' | 'closed'>('open');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Modal 2: Assign Trainer
  const [assignModalGroup, setAssignModalGroup] = useState<GroupItemRecord | null>(null);
  const [assignTrainerId, setAssignTrainerId] = useState('');
  const [assignSubject, setAssignSubject] = useState('');
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Modal 3: Schedule Lesson
  const [scheduleModalGroup, setScheduleModalGroup] = useState<GroupItemRecord | null>(null);
  const [scheduleStartsAt, setScheduleStartsAt] = useState('');
  const [scheduleMeetingUrl, setScheduleMeetingUrl] = useState('');
  const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // WP-5 modal accessibility (Escape close, focus trap, focus return)
  const createGroupModal = useModalTrap(showCreateModal, () => setShowCreateModal(false));
  const assignTrainerModal = useModalTrap(Boolean(assignModalGroup), () => setAssignModalGroup(null));
  const scheduleLessonModal = useModalTrap(Boolean(scheduleModalGroup), () => setScheduleModalGroup(null));

  async function loadData() {
    if (!supabase) return;
    try {
      setLoading(true);
      setError(null);
      const [gRes, tRes, cRes, pRes] = await Promise.all([
        supabase
          .from('groups')
          .select('id, code, level_name, status, planned_lessons, lesson_minutes, course_id, course:courses(id, title)')
          .order('code'),
        supabase
          .from('trainer_assignments')
          .select('id, group_id, trainer_id, subject, ended_at')
          .is('ended_at', null),
        supabase
          .from('courses')
          .select('id, title')
          .order('title'),
        supabase
          .from('profiles')
          .select('id, display_name')
          .order('display_name'),
      ]);

      if (gRes.error) throw gRes.error;
      if (tRes.error) throw tRes.error;
      if (cRes.error) throw cRes.error;
      if (pRes.error) throw pRes.error;

      const profileNameMap = new Map<string, string>();
      for (const p of pRes.data ?? []) {
        profileNameMap.set(p.id, p.display_name);
      }

      const trainerMap = new Map<string, { assignment_id: string; trainer_id: string; name: string; subject: string }>();
      for (const item of tRes.data ?? []) {
        trainerMap.set(item.group_id, {
          assignment_id: item.id,
          trainer_id: item.trainer_id,
          name: profileNameMap.get(item.trainer_id) || item.trainer_id.slice(0, 8),
          subject: item.subject,
        });
      }

      const parsedGroups: GroupItemRecord[] = (gRes.data ?? []).map((g: any) => ({
        id: g.id,
        code: g.code,
        level_name: g.level_name,
        status: g.status,
        planned_lessons: g.planned_lessons,
        lesson_minutes: g.lesson_minutes,
        course_id: g.course_id,
        course: Array.isArray(g.course) ? g.course[0] : g.course,
        assigned_trainer: trainerMap.get(g.id) || null,
      }));

      setGroups(parsedGroups);
      setCourses(cRes.data ?? []);
      setTrainers(
        (pRes.data ?? []).map((p: any) => ({
          id: p.id,
          display_name: p.display_name || p.id.slice(0, 8),
        }))
      );

      if (cRes.data && cRes.data.length > 0 && !createCourseId) {
        setCreateCourseId(cRes.data[0].id);
      }
      if (pRes.data && pRes.data.length > 0 && !assignTrainerId) {
        setAssignTrainerId(pRes.data[0].id);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // 1. Create Group
  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!createCourseId || !createCode.trim() || !createLevelName.trim()) {
      setCreateError(locale === 'ar' ? 'يرجى استيفاء جميع الحقول الإلزامية للمجموعة.' : 'Please fill all required group fields.');
      return;
    }

    setCreateSubmitting(true);
    setCreateError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('create_group', {
        p_course_id: createCourseId,
        p_code: createCode.trim(),
        p_level_name: createLevelName.trim(),
        p_planned_lessons: createPlannedLessons,
        p_lesson_minutes: createLessonMinutes,
        p_status: createStatus,
      });

      if (rpcErr) throw rpcErr;

      invalidateOverviewCounts();
      setActionNotice({
        kind: 'success',
        message: locale === 'ar' ? `تم إنشاء المجموعة (${createCode}) بنجاح.` : `Group (${createCode}) created successfully.`,
      });
      setShowCreateModal(false);
      setCreateCode('');
      setCreateLevelName('');
      await loadData();
    } catch (err: unknown) {
      setCreateError(humanizeErrorMessage(err));
    } finally {
      setCreateSubmitting(false);
    }
  }

  // 2. Assign Trainer
  async function handleAssignTrainer(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !assignModalGroup) return;
    if (!assignTrainerId) {
      setAssignError(locale === 'ar' ? 'يرجى اختيار المدرب.' : 'Please select a trainer.');
      return;
    }

    setAssignSubmitting(true);
    setAssignError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('assign_trainer_to_group', {
        p_group_id: assignModalGroup.id,
        p_trainer_id: assignTrainerId,
        p_subject: assignSubject.trim() || assignModalGroup.course?.title || 'Computer Science',
      });

      if (rpcErr) throw rpcErr;

      setActionNotice({
        kind: 'success',
        message: locale === 'ar' ? `تم إسناد المدرب للمجموعة (${assignModalGroup.code}) بنجاح.` : `Trainer assigned to group (${assignModalGroup.code}) successfully.`,
      });
      setAssignModalGroup(null);
      await loadData();
    } catch (err: unknown) {
      setAssignError(humanizeErrorMessage(err));
    } finally {
      setAssignSubmitting(false);
    }
  }

  // 3. Schedule Lesson
  async function handleScheduleLesson(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !scheduleModalGroup) return;
    if (!scheduleStartsAt) {
      setScheduleError(locale === 'ar' ? 'يرجى تحديد موعد المحاضرة.' : 'Please select lesson start time.');
      return;
    }

    setScheduleSubmitting(true);
    setScheduleError(null);
    try {
      if (scheduleMeetingUrl.trim()) {
        const { error: linkErr } = await supabase.rpc('set_group_meeting_link', {
          p_group_id: scheduleModalGroup.id,
          p_provider: 'teams',
          p_meeting_url: scheduleMeetingUrl.trim(),
        });
        if (linkErr) throw linkErr;
      }

      const { error: rpcErr } = await supabase.rpc('schedule_group_lesson', {
        p_group_id: scheduleModalGroup.id,
        p_starts_at: new Date(scheduleStartsAt).toISOString(),
      });

      if (rpcErr) throw rpcErr;

      setActionNotice({
        kind: 'success',
        message: locale === 'ar' ? `تمت جدولة المحاضرة للمجموعة (${scheduleModalGroup.code}) بنجاح. يستخدم الرابط الثابت للمجموعة.` : `Lesson scheduled for group (${scheduleModalGroup.code}) successfully. The group link is reused.`,
      });
      setScheduleModalGroup(null);
      await loadData();
    } catch (err: unknown) {
      setScheduleError(humanizeErrorMessage(err));
    } finally {
      setScheduleSubmitting(false);
    }
  }

  const filteredGroups = groups.filter((g) => {
    const q = searchQuery.toLowerCase();
    return (
      g.code.toLowerCase().includes(q) ||
      g.level_name.toLowerCase().includes(q) ||
      (g.course?.title || '').toLowerCase().includes(q) ||
      (g.assigned_trainer?.name || '').toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div className="admin-action-bar">
        <div>
          <h3>{t('المجموعات الدراسية والتدريب')}</h3>
          <p>{t('إنشاء المجموعات وإسناد المدربين الأكاديميين وجدولة محاضراتها.')}</p>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted)' }}>
            {t('لا تُنشأ غرفة Microsoft Teams من هذه الواجهة ولا تُرسل روابط تلقائيًا.')}
          </p>
        </div>
        <div className="admin-action-buttons">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowCreateModal(true);
              setCreateError(null);
            }}
          >
            + {t('إنشاء مجموعة دراسية جديدة')}
          </button>
        </div>
      </div>

      {actionNotice && (
        <div style={{ marginBottom: 16 }}>
          <StatusPanel kind={actionNotice.kind} message={actionNotice.message} />
        </div>
      )}

      {loading && <StatusPanel kind="loading" message={t('جارٍ جلب المجموعات الدراسية…')} />}
      {error && <StatusPanel kind="error" message={error} />}

      {!loading && !error && (
        <div className="admin-table-card">
          <div className="admin-table-toolbar">
            <label htmlFor={searchId}>
              {t('بحث داخل المجموعات')}
              <input
                id={searchId}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('اكتب رمز المجموعة أو المقرر أو المدرب…')}
              />
            </label>
            <span>
              {t('عدد النتائج')}: {filteredGroups.length} {t('من أصل')} {groups.length}
            </span>
          </div>

          <div className="admin-table-scroll" tabIndex={0} aria-label={t('المجموعات الدراسية')}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('رمز المجموعة')}</th>
                  <th>{t('المقرر الدراسي')}</th>
                  <th>{t('المستوى الأكاديمي')}</th>
                  <th>{t('الحالة')}</th>
                  <th>{t('الخطة')}</th>
                  <th>{t('المدرب المسند')}</th>
                  <th>{t('إجراءات تشغيلية')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.map((g) => {
                  let statusBadge = <span className="badge badge-neutral">{g.status}</span>;
                  if (g.status === 'open') {
                    statusBadge = <span className="badge badge-success">{t('مفتوحة للقبول')}</span>;
                  } else if (g.status === 'in_progress') {
                    statusBadge = <span className="badge badge-blue">{t('قيد التدريس')}</span>;
                  } else if (g.status === 'closed') {
                    statusBadge = <span className="badge badge-neutral">{t('مغلقة')}</span>;
                  }

                  return (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.code}</strong>
                        <br />
                        <code style={{ fontSize: 11, color: 'var(--muted)' }}>{g.id.slice(0, 8)}</code>
                      </td>
                      <td>{g.course?.title || t('مقرر عام')}</td>
                      <td>{g.level_name}</td>
                      <td>{statusBadge}</td>
                      <td>
                        <span style={{ fontSize: 12 }}>
                          {g.planned_lessons} {t('محاضرة')} / {g.lesson_minutes} {t('دقيقة')}
                        </span>
                      </td>
                      <td>
                        {g.assigned_trainer ? (
                          <div>
                            <span className="badge badge-blue">{g.assigned_trainer.name}</span>
                            <br />
                            <small style={{ fontSize: 11, color: 'var(--muted)' }}>
                              {g.assigned_trainer.subject}
                            </small>
                          </div>
                        ) : (
                          <span className="badge badge-warn">{t('غير مسند')}</span>
                        )}
                      </td>
                      <td>
                        <div className="admin-actions-cell">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setAssignModalGroup(g);
                              setAssignSubject(g.course?.title || 'Computer Science');
                              setAssignError(null);
                            }}
                          >
                            {t('إسناد مدرب')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setScheduleModalGroup(g);
                               setScheduleMeetingUrl('');
                              setScheduleError(null);
                            }}
                          >
                            {t('جدولة محاضرة واستخدام رابط Teams للمجموعة')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredGroups.length === 0 && (
                  <tr>
                    <td className="admin-table-empty" colSpan={7}>
                      {t('لا توجد مجموعات مطابقة للبحث.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 1: Create Group */}
      {showCreateModal && (
        <div className="admin-modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div
            ref={createGroupModal.dialogRef}
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t('إنشاء مجموعة دراسية جديدة')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <h3>{t('إنشاء مجموعة دراسية جديدة')}</h3>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setShowCreateModal(false)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {createError && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel kind="error" message={createError} />
              </div>
            )}

            <form onSubmit={handleCreateGroup}>
              <div className="admin-form-group">
                <label>{t('المقرر الدراسي')} *</label>
                <select
                  value={createCourseId}
                  onChange={(e) => setCreateCourseId(e.target.value)}
                  required
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-form-group">
                <label>{t('رمز المجموعة (Code)')} *</label>
                <input
                  type="text"
                  required
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value)}
                  placeholder={t('مثال: GRP-AI101-C')}
                />
              </div>

              <div className="admin-form-group">
                <label>{t('اسم المستوى الأكاديمي')} *</label>
                <input
                  type="text"
                  required
                  value={createLevelName}
                  onChange={(e) => setCreateLevelName(e.target.value)}
                  placeholder={t('مثال: المستوى 01: أساسيات الخوارزميات')}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="admin-form-group">
                  <label>{t('عدد المحاضرات المقررة')} *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={createPlannedLessons}
                    onChange={(e) => setCreatePlannedLessons(parseInt(e.target.value, 10) || 12)}
                  />
                </div>
                <div className="admin-form-group">
                  <label>{t('مدة المحاضرة (بالدقائق)')} *</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    required
                    value={createLessonMinutes}
                    onChange={(e) => setCreateLessonMinutes(parseInt(e.target.value, 10) || 60)}
                  />
                </div>
              </div>

              <div className="admin-form-group">
                <label>{t('حالة المجموعة')} *</label>
                <select
                  value={createStatus}
                  onChange={(e) => setCreateStatus(e.target.value as any)}
                >
                  <option value="open">{t('مفتوحة للقبول والتسكين (open)')}</option>
                  <option value="in_progress">{t('قيد التدريس والنشاط (in_progress)')}</option>
                  <option value="closed">{t('مغلقة ومكتملة (closed)')}</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                  disabled={createSubmitting}
                >
                  {t('إلغاء')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={createSubmitting}
                >
                  {createSubmitting ? t('جارٍ الإنشاء…') : t('إنشاء المجموعة وتفعيلها')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Assign Trainer */}
      {assignModalGroup && (
        <div className="admin-modal-overlay" onClick={() => setAssignModalGroup(null)}>
          <div
            ref={assignTrainerModal.dialogRef}
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t('إسناد مدرب للمجموعة')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <h3>{t('إسناد مدرب للمجموعة')}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  {assignModalGroup.code} — {assignModalGroup.course?.title}
                </p>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setAssignModalGroup(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {assignError && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel kind="error" message={assignError} />
              </div>
            )}

            <form onSubmit={handleAssignTrainer}>
              <div className="admin-form-group">
                <label>{t('اختيار المدرب')} *</label>
                <select
                  value={assignTrainerId}
                  onChange={(e) => setAssignTrainerId(e.target.value)}
                  required
                >
                  {trainers.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.display_name} ({tr.id.slice(0, 8)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-form-group">
                <label>{t('التخصص / المادة الدراسية')} *</label>
                <input
                  type="text"
                  required
                  value={assignSubject}
                  onChange={(e) => setAssignSubject(e.target.value)}
                  placeholder={t('مثال: علوم الحاسب والبرمجة')}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAssignModalGroup(null)}
                  disabled={assignSubmitting}
                >
                  {t('إلغاء')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={assignSubmitting}
                >
                  {assignSubmitting ? t('جارٍ الإسناد…') : t('إسناد المدرب للمجموعة')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Schedule Lesson with Group Teams Link */}
      {scheduleModalGroup && (
        <div className="admin-modal-overlay" onClick={() => setScheduleModalGroup(null)}>
          <div
            ref={scheduleLessonModal.dialogRef}
            className="admin-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t('جدولة محاضرة باستخدام رابط Teams للمجموعة')}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div>
                <h3>{t('جدولة محاضرة باستخدام رابط Teams للمجموعة')}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  {scheduleModalGroup.code} — {scheduleModalGroup.course?.title}
                </p>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setScheduleModalGroup(null)}
                aria-label={t('إغلاق')}
              >
                <IconX width={16} height={16} />
              </button>
            </div>

            {scheduleError && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel kind="error" message={scheduleError} />
              </div>
            )}

            {!scheduleModalGroup.assigned_trainer && (
              <div style={{ marginBottom: 14 }}>
                <StatusPanel
                  kind="error"
                  message={t('تنبيه: لا يوجد مدرب مسند لهذه المجموعة حالياً. يرجى إسناد مدرب أولاً قبل جدولة المحاضرة.')}
                />
              </div>
            )}

            <form onSubmit={handleScheduleLesson}>
              <div className="admin-form-group">
                <label>{t('موعد ووقت بدء المحاضرة')} *</label>
                <input
                  type="datetime-local"
                  required
                  value={scheduleStartsAt}
                  onChange={(e) => setScheduleStartsAt(e.target.value)}
                />
              </div>

              <div className="admin-form-group">
                <label>{t('رابط Microsoft Teams الثابت للمجموعة (اختياري)')}</label>
                <input
                  type="url"
                  value={scheduleMeetingUrl}
                  onChange={(e) => setScheduleMeetingUrl(e.target.value)}
                  placeholder="https://teams.microsoft.com/l/meetup-join/..."
                />
                <small style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {t('يُحفظ الرابط على المجموعة ويُستخدم في جميع محاضراتها. قبول الدخول والحضور يدويان.')}
                </small>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setScheduleModalGroup(null)}
                  disabled={scheduleSubmitting}
                >
                  {t('إلغاء')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={scheduleSubmitting || !scheduleModalGroup.assigned_trainer}
                >
                  {scheduleSubmitting ? t('جارٍ الحفظ…') : t('جدولة المحاضرة وتفعيل البث')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function CertificatesPage() {
  const { t, locale } = useLocale();
  const [eligible, setEligible] = useState<any[]>([]);
  const [loadingEligible, setLoadingEligible] = useState(true);
  const [eligibleError, setEligibleError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      try {
        if (!supabase) return;
        const { data, error } = await supabase
          .from('assessments')
          .select('id, score, is_final, approved_at, enrollment:enrollments!assessments_enrollment_id_fkey(id, course:courses(title))')
          .eq('is_final', true)
          .gte('score', 75)
          .not('approved_at', 'is', null);

        if (cancelled) return;
        if (error) throw error;
        setEligible(data ?? []);
      } catch (e: any) {
        if (!cancelled) setEligibleError(e.message || String(e));
      } finally {
        if (!cancelled) setLoadingEligible(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="admin-certificates-page" style={{ display: 'grid', gap: 24 }}>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('وحدة إدارة الشهادات')}</p>
        <h3>{t('إصدار الشهادات المعتمدة')}</h3>
        <p>
          {t(
            'هذه المساحة مخصصة للإدارة والمشرفين المخولين فقط لإصدار الشهادات الرسمية بعد التحقق من استيفاء معايير الاجتياز الأكاديمي (درجة 75% فأكثر، تقييم نهائي، واعتماد رسمي).',
          )}
        </p>
      </article>

      {/* Eligible Assessments Panel */}
      <article className="program-card admin-info-card">
        <h3>{t('التقييمات المؤهلة للإصدار (درجة ≥ 75، معتمد، نهائي)')}</h3>
        {loadingEligible && <StatusPanel kind="loading" message={t('جارٍ التحقق من التقييمات المؤهلة…')} />}
        {eligibleError && <StatusPanel kind="error" message={eligibleError} />}
        {!loadingEligible && !eligibleError && eligible.length === 0 && (
          <StatusPanel kind="empty" message={t('لا توجد تقييمات مؤهلة جديدة للإصدار حالياً.')} />
        )}
        {!loadingEligible && eligible.length > 0 && (
          <div className="admin-table-scroll" style={{ marginTop: 14 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('معرف التقييم')}</th>
                  <th>{t('المقرر')}</th>
                  <th>{t('الدرجة')}</th>
                  <th>{t('تاريخ الاعتماد')}</th>
                  <th>{t('الحالة')}</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((a: any) => (
                  <tr key={a.id}>
                    <td><code>{a.id.slice(0, 8)}</code></td>
                    <td>{a.enrollment?.course?.title || t('كورس معتمد')}</td>
                    <td><strong>{a.score} / 100</strong></td>
                    <td>{a.approved_at ? new Date(a.approved_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                    <td><span style={{ color: 'var(--success)', fontWeight: 700 }}>{t('مؤهل للإصدار')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* Certificate Issuance Form */}
      <CertificateIssuePage />
    </div>
  );
}

function FinancePage() {
  const { t } = useLocale();
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <FinanceOperationsManager />

      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الاشتراك')}</p>
          <h3>{t('قيمة يحددها المشرف أو المدير')}</h3>
          <p>{t('لا سعر افتراضي. العملات المعتمدة EGP وSAR وAED؛ ولا تحويل تلقائي.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الاستحقاق')}</p>
          <h3>{t('إنشاء يدوي بعد الاشتراك')}</h3>
          <p>{t('لا ينشئ النظام استحقاقات دورية تلقائيًا أو عبر cron في الإصدار الأول.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الحجب المالي')}</p>
          <h3>{t('رفع الحجب يدويًا')}</h3>
          <p>{t('لا يرفع النظام الحجب تلقائيًا بعد السداد إلا بقرار تدقيقي.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('حالة التفويض')}</p>
          <h3>{t('خضوع لسياسات الوصول')}</h3>
          <p>{t('كل إجراء مالي يتطلب grant ونطاقًا وحالة حساب صحيحة وتدقيقًا خادميًا.')}</p>
        </article>
      </div>
    </div>
  );
}

function OperationsPage() {
  const { t, locale } = useLocale();
  const [audits, setAudits] = useState<(string | number)[][]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function loadAudits() {
      if (!supabase) return;
      try {
        setLoading(true);
        setError(null);
        const { data, error: aErr } = await supabase
          .from('audit_events')
          .select('id, actor_id, action_key, subject_type, subject_id, occurred_at')
          .order('occurred_at', { ascending: false })
          .limit(50);

        if (cancelled) return;
        if (aErr) throw aErr;

        const formatted = (data ?? []).map((ev: any) => [
          ev.id.slice(0, 8),
          ev.action_key,
          ev.subject_type,
          ev.subject_id ? String(ev.subject_id).slice(0, 8) : '—',
          ev.occurred_at ? new Date(ev.occurred_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
          ev.actor_id ? String(ev.actor_id).slice(0, 8) : '—',
        ]);
        setAudits(formatted);
      } catch (err: unknown) {
        if (!cancelled) setError(humanizeErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAudits();
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <LiveAdminTable
        caption={t('سجل التدقيق المؤسسي والرقابة')}
        columns={[t('معرف الحدث'), t('نوع الإجراء'), t('نوع الكائن'), t('معرف الكائن'), t('تاريخ الحدوث'), t('المسؤول')]}
        rows={audits}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد أحداث تدقيق مسجلة حالياً — تُسجَّل الأحداث الحساسة آلياً في قاعدة البيانات.')}
      />

      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('نزاهة سلسلة التدقيق')}</p>
          <h3>{t('تجميد وتوثيق غير قابل للتعديل')}</h3>
          <p>{t('جميع العمليات الحساسة (تغيير الأدوار، منح التفويضات، اعتماد الحضور، السداد المالي) ترتبط بسجل تدقيق محمي بسياسات الوصول المعتمدة.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الأرشيف والاحتفاظ')}</p>
          <h3>{t('جدول audit_archive')}</h3>
          <p>{t('الأرشفة أو الحفظ طويل الأمد يتم حصرياً بصلاحيات المدير العام وضمن سياسة الاحتفاظ المعتمدة.')}</p>
        </article>
      </div>
    </div>
  );
}

function ReportsPage() {
  const { t } = useLocale();
  // Phase 0 audit, decision 5 (owner-approved 17 Dec 2026): this page runs no
  // query and computes nothing, so it must not show a green success banner.
  // The neutral panel and the "planned" labels below say what is true today;
  // the real reports are built later.
  return (
    <>
      <StatusPanel kind="empty" message={t('لم تُبنَ هذه الصفحة بعد: لا يُنفَّذ أي استعلام هنا ولا تُحسب أي أرقام. المحتوى أدناه وصف للنية لا لحالة قائمة.')} />
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('مخطط — مصدر التقارير')}</p>
          <h3>{t('قاعدة بيانات الإنتاج')}</h3>
          <p>{t('عند بناء التقارير ستُحسب المؤشرات التشغيلية والنسب الإحصائية من السجلات الفعلية للمسارات والطلاب.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('مخطط — حماية البيانات')}</p>
          <h3>{t('الحد الأدنى من البيانات')}</h3>
          <p>{t('تلتزم التقارير عند بنائها بمبدأ تقليل البيانات وعدم إظهار الرقم القومي أو المعلومات الحساسة.')}</p>
        </article>
      </div>
    </>
  );
}

function SettingsPage() {
  const { t } = useLocale();
  // Phase 0 audit, decision 5 (owner-approved 17 Dec 2026): the four rows below
  // describe the intended configuration. Nothing on this page connects to the
  // services it names, so no row may read as a measured state.
  const settings = [
    [t('المصادقة'), t('مفعّلة حسب الإعداد — لا تُفحص من هذه الصفحة')],
    [t('قاعدة البيانات وحماية الصفوف'), t('مطبقة في قاعدة البيانات — لا تُفحص من هذه الصفحة')],
    [t('وحدة الشهادات'), t('إصدار مركزي واستعلام عام')],
    [t('التوقيت التشغيلي'), t('توقيت القاهرة الرسمي (Africa/Cairo)')],
  ];

  return (
    <>
      <StatusPanel kind="empty" message={t('هذه الصفحة عرض ثابت وليست فحصًا: لا تتحقق من المصادقة أو قاعدة البيانات أو التكاملات، والقيم أدناه إعداد مقصود لا نتيجة قياس.')} />
      <div className="admin-settings-list" style={{ marginTop: 18 }}>
        {settings.map(([name, value]) => (
          <article className="admin-setting-row" key={name}>
            <h3>{t(name)}</h3>
            <p>{t(value)}</p>
          </article>
        ))}
      </div>
    </>
  );
}

export function AdminWorkspace() {
  const { appPath, dir, href, locale, t } = useLocale();
  const { user, userRole, userRoles, signOut, displayName } = useAuth();
  // Show an administrator name, not a raw e-mail address.
  const heroName =
    displayName?.trim() ||
    (user?.email ? user.email.split('@')[0] : '') ||
    (locale === 'ar' ? 'مدير النظام' : 'Administrator');
  const page = pages.find((item) => item.path === appPath);

  const [liveCounts, setLiveCounts] = useState<Record<string, number> | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const isAdmin = userRole === 'admin' || (userRoles && userRoles.includes('admin'));

  useEffect(() => {
    if (!user || !isAdmin || !supabase) return;
    // A-5: only the overview renders these counters, and they are reused for the
    // rest of the session instead of being refetched on every admin route.
    const countsAction = overviewCountsAction(page?.id, user.id);
    if (countsAction === 'skip') return;
    if (countsAction === 'cached') {
      const cached = readOverviewCounts();
      if (cached) {
        setLiveCounts(cached);
        return;
      }
    }
    let cancelled = false;
    Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('enrollments').select('id', { count: 'exact', head: true }),
      supabase.from('admissions').select('id', { count: 'exact', head: true }),
      supabase.from('courses').select('id', { count: 'exact', head: true }),
      supabase.from('groups').select('id', { count: 'exact', head: true }),
      supabase.from('payments').select('id', { count: 'exact', head: true }),
    ]).then(([p, e, a, c, g, pay]) => {
      if (cancelled) return;
      if (p.error || e.error || a.error || c.error) {
        setLiveError((p.error || e.error || a.error || c.error)!.message);
        return;
      }
      const counts = {
        profiles: p.count ?? 0,
        enrollments: e.count ?? 0,
        admissions: a.count ?? 0,
        courses: c.count ?? 0,
        groups: g?.count ?? 0,
        payments: pay?.count ?? 0,
      };
      setLiveCounts(counts);
      writeOverviewCounts(user.id, counts);
    });
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, page?.id]);

  useEffect(() => {
    document.title = page ? `${t(page.title)} | TKA Egypt` : `${t('الصفحة غير موجودة')} | TKA Egypt`;
  }, [page, t]);

  if (!user || !isAdmin) {
    return (
      <div className="admin-workspace" dir={dir} lang={locale}>
        <section className="page-banner admin-banner">
          <div className="wrap">
            <p className="eyebrow"><span />{t('مساحة النظام الإداري')}</p>
            <h1>{locale === 'ar' ? 'غير مصرح بالوصول' : 'Access Restricted'}</h1>
            <p>{locale === 'ar' ? 'هذه المساحة مخصصة حصرياً لمديري النظام.' : 'This workspace is restricted exclusively to system administrators.'}</p>
          </div>
        </section>
        <section className="section">
          <div className="wrap">
            <Link className="button button-blue" to={href('/')}>
              {t('العودة إلى الرئيسية')}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="admin-workspace" dir={dir} lang={locale}>
        <section className="page-banner admin-banner">
          <div className="wrap">
            <p className="eyebrow"><span />{t('مساحة النظام الإداري')}</p>
            <h1>{t('الصفحة غير موجودة')}</h1>
            <p>{t('المسار المطلوب ليس ضمن صفحات لوحة الإدارة.')}</p>
          </div>
        </section>
        <section className="section">
          <div className="wrap">
            <Link className="button button-blue" to={href('/admin')}>
              {t('العودة إلى لوحة الإدارة')}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  function renderPageContent() {
    switch (page?.id) {
      case 'overview':
        return <Overview counts={liveCounts} error={liveError} />;
      case 'users':
        return (
          <>
            <UsersPage />
            <AdminLinkRequestsQueue locale={locale} />
          </>
        );
      case 'students':
        return <StudentsPage />;
      case 'admissions':
        return <AdmissionsPage />;
      case 'contact-requests':
        return <ContactRequestsQueue />;
      case 'placement':
        return <PlacementResultsQueue />;
      case 'courses':
        return <CoursesPage />;
      case 'groups':
        return <GroupsPage />;
      case 'finance':
        return <FinancePage />;
      case 'certificates':
        return <CertificatesPage />;
      case 'operations':
        return <OperationsPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return null;
    }
  }

  return (
    <div className="admin-workspace" dir={dir} lang={locale}>
      <section className="page-banner admin-banner">
        <div className="wrap">
          <p className="eyebrow"><span />{t('مساحة النظام الإداري')}</p>
          <h1 id="admin-page-title">{t(page.title)}</h1>
          <p>{t(page.description)}</p>
          {user && (
            <section className="sp-hero-user-data sp-hero-user-data-role" aria-label={locale === 'ar' ? 'بيانات المسؤول في الهيدر' : 'Admin identity in hero'}>
              <div className="sp-hero-user-row">
                <div className="sp-hero-identity">
                  <div className="sp-hero-avatar">
                    <span className="sp-hero-avatar-fill" aria-hidden="true" />
                    <span className="sp-hero-avatar-initials" style={{ display: 'block' }}>
                      {heroName.charAt(0).toUpperCase()}
                    </span>
                    <span className="sp-hero-avatar-state" />
                  </div>

                  <div className="sp-hero-identity-info">
                    <div className="sp-hero-name-row">
                      <h2 className="sp-hero-student-name">{heroName}</h2>
                      <span className="sp-hero-role-pill">{locale === 'ar' ? 'مدير معتمد (Admin)' : 'Verified Admin'}</span>
                    </div>
                    <div className="sp-hero-meta-bar">
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{locale === 'ar' ? 'الدور:' : 'Role:'}</span>
                        <span className="sp-hero-meta-val">{locale === 'ar' ? 'إدارة المنظومة الشاملة' : 'Platform Administration'}</span>
                      </div>
                      <span className="sp-hero-meta-dot" aria-hidden="true">•</span>
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{locale === 'ar' ? 'الصلاحية:' : 'Access:'}</span>
                        <span className="sp-hero-meta-val sp-hero-status-val">
                          <span className="sp-hero-status-dot" aria-hidden="true" />
                          {locale === 'ar' ? 'كامل الصلاحيات (Superuser)' : 'Full Access'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="sp-hero-utility">
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="sp-hero-util-btn sp-hero-util-btn-danger"
                    title={locale === 'ar' ? 'تسجيل الخروج من الحساب الإداري' : 'Sign Out'}
                  >
                    <IconLogout width={16} height={16} />
                    <span>{locale === 'ar' ? 'خروج' : 'Sign Out'}</span>
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </section>

      <div className="wrap admin-content">
        <div className="admin-layout">
          <nav className="admin-nav" aria-label={t('صفحات لوحة الإدارة')}>
            <p className="admin-nav-title">{t('أقسام اللوحة')}</p>
            {pages.map((item) => (
              <Link
                key={item.id}
                to={href(item.path)}
                className={`admin-nav-link${item.path === page.path ? ' active' : ''}`}
                aria-current={item.path === page.path ? 'page' : undefined}
              >
                {t(item.label)}
              </Link>
            ))}
          </nav>

          <section className="admin-main" aria-label={t(page.label)}>
            {page.id !== 'overview' && (
              <div className="admin-content-bar">
                <Link className="button button-blue" to={href('/admin')}>
                  {t('نظرة عامة')}
                </Link>
              </div>
            )}
            {renderPageContent()}
          </section>
        </div>
      </div>
    </div>
  );
}
