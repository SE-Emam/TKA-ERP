import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../../lib/supabase/client';
import {
  translateEnrollmentStatus,
  translateAttendanceStatus,
  translateAdmissionStatus,
  translateGroupStatus,
  translateLessonStatus,
} from '../../i18n/status';
import { AdmissionsActionManager } from '../admissions/AdmissionsActionManager';
import { TrainerAttendanceManager } from '../trainer/TrainerAttendanceManager';
import { TrainerAssessmentManager } from '../trainer/TrainerAssessmentManager';
import { TrainerLessonsManager } from '../trainer/TrainerLessonsManager';
import { StudentProfileDashboard } from '../student/StudentProfileDashboard';
import { GuardianWorkspaceView } from '../guardian/GuardianWorkspaceView';
import { SupervisorOperationsDesk, type DeskTab } from '../supervisor/SupervisorOperationsDesk';
import { IconSettings, IconCamera } from '../student/icons';
import { AvatarEditModal, SettingsModal, readLocalAvatar } from '../student/UserProfileModals';
import './role-workspaces.css';

type WorkspaceRole = 'student' | 'trainer' | 'guardian' | 'supervisor';

interface WorkspacePage {
  path: string;
  role: WorkspaceRole;
  navLabel: string;
  title: string;
  description: string;
  notice: string;
  isLiveBacked?: boolean;
  cards: { eyebrow: string; title: string; description: string }[];
}

const pages: WorkspacePage[] = [
  {
    path: '/student',
    role: 'student',
    navLabel: 'الرئيسية',
    title: 'مساحة الطالب',
    description: 'ملخص تسجيلاتك الدراسية وتقدمك الأكاديمي.',
    notice: 'بيانات حية محمية وفق سياسات الوصول المعتمدة لحسابك.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'التسجيلات', title: 'الكورسات المسجلة', description: 'التسجيلات المعتمدة المرتبطة بحسابك الأكاديمي.' },
      { eyebrow: 'التقدم', title: 'المستوى والتقييمات', description: 'النتائج المعتمدة وسجل المحاولات الرسمية.' },
      { eyebrow: 'المحاضرات', title: 'المحاضرات والدروس', description: 'مواعيد المحاضرات وحالة الحضور والغياب.' },
    ],
  },
  {
    path: '/student/courses',
    role: 'student',
    navLabel: 'كورساتي',
    title: 'كورساتي وتسجيلاتي',
    description: 'سجل الكورسات وحالة كل تسجيل.',
    notice: 'بيانات حية لتسجيلاتك وكورساتك المعتمدة.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'حالة الوصول', title: 'التسجيل المعتمد', description: 'يُفتح محتوى الكورس وفق حالة التسجيل المعتمدة.' }],
  },
  {
    path: '/student/lessons',
    role: 'student',
    navLabel: 'المحاضرات',
    title: 'المحاضرات والجدول',
    description: 'محاضرات المجموعات المسجلة وحالة الحضور.',
    notice: 'بيانات حية لسجل الحضور والغياب.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'الحضور', title: 'سجل الحضور', description: 'حالات الحضور والغياب المعتمدة من المدرب.' }],
  },
  {
    path: '/student/progress',
    role: 'student',
    navLabel: 'التقدم والتقييم',
    title: 'التقدم والتقييمات',
    description: 'نتائج التقييمات المعتمدة ومسار المستوى.',
    notice: 'بيانات حية للتقييمات والدرجات المعتمدة.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'حد الاجتياز', title: '75% للتقييم النهائي', description: 'يُحفظ الاعتماد النهائي للمدرب كمرجع رسمي لاجتياز المستوى.' },
      { eyebrow: 'إعادة التقييم', title: 'محاولات مستقلة', description: 'كل تقييم جديد يُحفظ بسجل مستقل في سجل التقييمات.' },
    ],
  },
  {
    path: '/student/notifications',
    role: 'student',
    navLabel: 'الإشعارات',
    title: 'إشعارات الطالب',
    description: 'حالة إشعارات الدراسة والتسجيل والتنبيهات الأكاديمية.',
    notice: 'معاينة تجريبية لنظام الإشعارات الأكاديمية والتنبيهات.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'الإشعارات', title: 'تنبيهات النظام', description: 'تظهر هنا التنبيهات الأكاديمية والجدولية.' }],
  },
  {
    path: '/student/profile',
    role: 'student',
    navLabel: 'الملف الشخصي',
    title: 'الملف الشخصي للطالب',
    description: 'عرض الملف الشخصي وفق الحقول المعتمدة.',
    notice: 'معاينة لبيانات الحساب الشخصي واللغة المفضلة.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'البيانات الشخصية', title: 'بيانات الحساب', description: 'اسم العرض والبريد الإلكتروني واللغة المفضلة.' }],
  },
  {
    path: '/trainer',
    role: 'trainer',
    navLabel: 'الرئيسية',
    title: 'مساحة المدرب',
    description: 'ملخص المجموعات والمواد المسندة والمهام التعليمية.',
    notice: 'بيانات حية للإسنادات والمجموعات المسندة إليك.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'الإسناد', title: 'مجموعاتي المسندة', description: 'المجموعات والطلاب المسندون للمدرب وفق الإسناد المعتمد.' },
      { eyebrow: 'المحاضرات', title: 'الجدولة والرابط', description: 'محاضرات المجموعات المسندة ومواعيدها.' },
      { eyebrow: 'التقييم', title: 'الحضور والنتائج', description: 'إدخال واعتماد تقييمات الطلاب وحضور المحاضرات.' },
    ],
  },
  {
    path: '/trainer/groups',
    role: 'trainer',
    navLabel: 'المجموعات',
    title: 'مجموعات المدرب',
    description: 'المجموعات المرتبطة بإسنادات المدرب النشطة.',
    notice: 'بيانات حية للمجموعات المسندة للمدرب.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'النطاق', title: 'الإسناد يحدد الوصول', description: 'لكل مدرب مادة أو تخصص محدد ضمن المجموعة.' }],
  },
  {
    path: '/trainer/lessons',
    role: 'trainer',
    navLabel: 'المحاضرات',
    title: 'محاضرات المدرب',
    description: 'المحاضرات ومواعيدها وروابطها ضمن الإسناد.',
    notice: 'بيانات حية لجدول المحاضرات.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'الجدول', title: 'المحاضرات المجدولة', description: 'جدول المحاضرات وحالتها الزمنية.' }],
  },
  {
    path: '/trainer/attendance',
    role: 'trainer',
    navLabel: 'الحضور',
    title: 'الحضور والغياب',
    description: 'سجل حضور كل طالب لكل محاضرة.',
    notice: 'بيانات حية لسجل الحضور والغياب.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'الاعتذار', title: 'حد أقصى ثلاثة أعذار', description: 'تُطبق القاعدة عند حفظ السجل من خلال الخدمة المعتمدة.' },
      { eyebrow: 'الاعتماد', title: 'اعتماد المدرب', description: 'تسجيل الحضور يخضع لسياسات التجميد والتدقيق.' },
    ],
  },
  {
    path: '/trainer/assessments',
    role: 'trainer',
    navLabel: 'التقييمات',
    title: 'التقييمات',
    description: 'التقييمات المسجلة من المدرب للطلاب.',
    notice: 'بيانات حية للتقييمات المعتمدة.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'النهائي', title: 'عتبة الاجتياز 75%', description: 'النتيجة النهائية المعتمدة تؤهل لإصدار الشهادة.' },
      { eyebrow: 'الانقطاع', title: 'ضوابط الاستمرارية', description: 'شهر أو أكثر يتطلب قرار إعادة التسكين.' },
    ],
  },
  {
    path: '/trainer/tasks',
    role: 'trainer',
    navLabel: 'المهام',
    title: 'المهام والواجبات',
    description: 'مهام الطلاب ومشاريعهم ضمن المجموعة المسندة.',
    notice: 'معاينة لأنشطة ومشاريع الطلاب ضمن المجموعات.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'المواد', title: 'الأنشطة العملية', description: 'متابعة تقدم الطلاب في المشاريع والمهام.' }],
  },
  {
    path: '/trainer/notifications',
    role: 'trainer',
    navLabel: 'الإشعارات',
    title: 'إشعارات المدرب',
    description: 'تنبيهات أعمال الطلاب ومواعيد المجموعات.',
    notice: 'معاينة للتنبيهات التشغيلية وجدول المجموعات.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'التنبيهات', title: 'جدول المجموعات', description: 'إشعارات المواعيد ومتابعات المهام.' }],
  },
  {
    path: '/trainer/profile',
    role: 'trainer',
    navLabel: 'الملف الشخصي',
    title: 'ملف المدرب',
    description: 'بيانات المدرب وفق الحقول المعتمدة.',
    notice: 'معاينة للملف المهني وبيانات التواصل.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'الملف', title: 'بيانات المدرب', description: 'المعلومات الشخصية واللغة المفضلة.' }],
  },
  {
    path: '/guardian',
    role: 'guardian',
    navLabel: 'الرئيسية',
    title: 'مساحة ولي الأمر',
    description: 'ملخص لبيانات الطالب المرتبط فقط وفق سياسات الخصوصية.',
    notice: 'بيانات حية للطالب المرتبط بحسابك.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'النطاق', title: 'طالب مرتبط', description: 'يُعرض الطالب المرتبط بحسابك وفق التحقق الرسمي.' },
      { eyebrow: 'المتابعة', title: 'حالة الدراسة', description: 'متابعة تسجيلات الطالب والدرجات المعتمدة.' },
      { eyebrow: 'الشهادات', title: 'الإنجازات والتقييم', description: 'استعراض التقييمات النهائية ونتائج الاختبارات.' },
    ],
  },
  {
    path: '/guardian/student',
    role: 'guardian',
    navLabel: 'ملخص الطالب',
    title: 'ملخص الطالب المرتبط',
    description: 'بيانات وكورسات الطالب المرتبط بحسابك.',
    notice: 'بيانات حية للطالب المرتبط وتسجيلاته الدراسية.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'عرض آمن', title: 'حماية البيانات', description: 'تُعرض بيانات الطالب المرتبط فقط دون غيره.' }],
  },
  {
    path: '/guardian/courses',
    role: 'guardian',
    navLabel: 'الكورسات والإنجازات',
    title: 'كورسات وإنجازات الطالب',
    description: 'الكورسات المسجلة والمكتملة للطالب المرتبط.',
    notice: 'بيانات حية للتسجيلات الأكاديمية.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'الكورسات', title: 'التسجيلات الدراسية', description: 'سجل البرامج والدورات التي يدرسها الطالب.' }],
  },
  {
    path: '/guardian/letters',
    role: 'guardian',
    navLabel: 'خطابات التقييم',
    title: 'خطابات التقييم',
    description: 'نسخ الخطابات والتقييمات الصادرة للطالب.',
    notice: 'معاينة لخطابات التقييم والتقارير الأكاديمية الصادرة.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'الخطابات', title: 'تقييمات الأداء', description: 'نتائج تقييم المدرب وتقارير التقدم.' }],
  },
  {
    path: '/guardian/notifications',
    role: 'guardian',
    navLabel: 'الإشعارات',
    title: 'إشعارات ولي الأمر',
    description: 'التنبيهات الأكاديمية الخاصة بالطالب المرتبط.',
    notice: 'معاينة للإشعارات والمتابعات الدورية لولي الأمر.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'الإشعارات', title: 'المتابعة الدورية', description: 'تنبيهات الحضور والإنجازات الدراسية.' }],
  },
  {
    path: '/supervisor',
    role: 'supervisor',
    navLabel: 'الرئيسية',
    title: 'مساحة المشرف',
    description: 'أعمال المشرف ضمن التفويضات والنطاقات المعتمدة.',
    notice: 'بيانات حية للتفويضات وطلبات القبول ضمن نطاقك.',
    isLiveBacked: true,
    cards: [
      { eyebrow: 'الطلبات', title: 'مراجعة طلبات القبول', description: 'طلبات التسجيل المتاحة ضمن نطاق المشرف النشط.' },
      { eyebrow: 'الصلاحيات', title: 'التفويضات النشطة', description: 'سجل الصلاحيات الممنوحة من المدير بحسب النطاق.' },
      { eyebrow: 'المتابعة', title: 'الجودة والتشغيل', description: 'متابعة المجموعات والمسارات التدريبية.' },
    ],
  },
  {
    path: '/supervisor/admissions',
    role: 'supervisor',
    navLabel: 'القبول',
    title: 'مراجعة طلبات القبول',
    description: 'طلبات التسجيل التي تقع ضمن نطاق تفويض المشرف.',
    notice: 'بيانات حية موصولة بجدول admissions.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'القبول', title: 'مراجعة الطلبات', description: 'مراجعة بيانات المتقدمين واتخاذ قرارات القبول.' }],
  },
  {
    path: '/supervisor/students',
    role: 'supervisor',
    navLabel: 'الطلاب',
    title: 'الطلاب والتسجيلات',
    description: 'تسجيلات الطلاب وحالتها ضمن نطاق المشرف.',
    notice: 'بيانات حية للتسجيلات حسب النطاق الممنوح.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'الطلاب', title: 'تسجيلات الكورسات', description: 'تسجيل الطلاب وتعديل حالة التسجيل ضمن النطاق.' }],
  },
  {
    path: '/supervisor/groups',
    role: 'supervisor',
    navLabel: 'المجموعات',
    title: 'المجموعات والتسكين',
    description: 'المجموعات والانتظار والتسكين ضمن نطاق المشرف.',
    notice: 'بيانات حية موصولة بجدول groups.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'المجموعات', title: 'حالة المجموعات', description: 'متابعة أعداد الطلاب وتسكين المجموعات.' }],
  },
  {
    path: '/supervisor/trainers',
    role: 'supervisor',
    navLabel: 'المدربون',
    title: 'متابعة المدربين',
    description: 'إسنادات ومتابعة عمل المدربين ضمن النطاق.',
    notice: 'معاينة لإسنادات ومتابعة أداء المدربين.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'المدربون', title: 'متابعة الأداء', description: 'المدربون المسندون للمجموعات.' }],
  },
  {
    path: '/supervisor/finance',
    role: 'supervisor',
    navLabel: 'المالية والتفويضات',
    title: 'التفويضات والصلاحيات',
    description: 'سجل صلاحيات المشرف ونطاقاتها الرسمية.',
    notice: 'بيانات حية للتفويضات المعتمدة ونطاقاتها.',
    isLiveBacked: true,
    cards: [{ eyebrow: 'التفويض', title: 'الصلاحيات المعتمدة', description: 'تفويضات المشرف الممنوحة من المدير العام.' }],
  },
  {
    path: '/supervisor/operations',
    role: 'supervisor',
    navLabel: 'الأعمال',
    title: 'سجل الأعمال التشغيلية',
    description: 'العمليات التشغيلية المعتمدة للمشرف.',
    notice: 'معاينة لسجل العمليات التشغيلية والمهام الأكاديمية.',
    isLiveBacked: false,
    cards: [{ eyebrow: 'الأعمال', title: 'المهام التشغيلية', description: 'إدارة وتنسيق الأنشطة الأكاديمية.' }],
  },
];

const roleDetails = {
  student: { title: 'مساحة الطالب', basePath: '/student' },
  trainer: { title: 'مساحة المدرب', basePath: '/trainer' },
  guardian: { title: 'مساحة ولي الأمر', basePath: '/guardian' },
  supervisor: { title: 'مساحة المشرف', basePath: '/supervisor' },
};

function supervisorTabForPath(path: string): DeskTab {
  switch (path) {
    case '/supervisor/students':
      return 'students';
    case '/supervisor/groups':
    case '/supervisor/trainers':
      return 'groups';
    case '/supervisor/finance':
      return 'finance';
    case '/supervisor/operations':
      return 'grants';
    case '/supervisor/admissions':
    default:
      return 'admissions';
  }
}

function LiveDataTable({
  caption,
  columns,
  rows,
  loading,
  error,
  emptyMessage,
}: {
  caption: string;
  columns: string[];
  rows: (string | number)[][];
  loading?: boolean;
  error?: string | null;
  emptyMessage?: string;
}) {
  const { t } = useLocale();
  const searchId = useId();
  const [query, setQuery] = useState('');

  if (loading) {
    return (
      <div className="role-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="loading" message={t('جارٍ جلب البيانات الحية من قاعدة البيانات…')} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="role-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="error" message={error} />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="role-table-card" style={{ padding: '24px 20px' }}>
        <StatusPanel kind="empty" message={emptyMessage || t('لا توجد سجلات مسجلة حالياً في قاعدة البيانات.')} />
      </div>
    );
  }

  const filteredRows = rows.filter((row) =>
    row.some((value) => String(value).toLocaleLowerCase().includes(query.toLocaleLowerCase())),
  );

  return (
    <div className="role-table-card">
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label htmlFor={searchId} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
          <span>{t('بحث:')}</span>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('اكتب للبحث…')}
            style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid var(--line)', fontSize: 13 }}
          />
        </label>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {t('عدد النتائج')}: {filteredRows.length} {t('من أصل')} {rows.length}
        </span>
      </div>
      <div className="role-table-scroll">
        <table className="role-table">
          <caption>{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx}>{cell}</td>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan={columns.length} style={{ textAlign: 'center', padding: '20px', color: 'var(--muted)' }}>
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

export function RoleWorkspace() {
  const { appPath, dir, href, locale, t } = useLocale();
  const { user, userRole, userRoles, displayName } = useAuth();
  // Show a person, not a raw e-mail address: the profile display name when
  // present, otherwise the local part of the address.
  const heroName =
    displayName?.trim() ||
    (user?.email ? user.email.split('@')[0] : '') ||
    (locale === 'ar' ? 'مستخدم' : 'User');
  const page = pages.find((item) => item.path === appPath);

  // Live data states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryStats, setSummaryStats] = useState<[string, string, string][]>([]);
  const [tableColumns, setTableColumns] = useState<string[]>([]);
  const [tableRows, setTableRows] = useState<(string | number)[][]>([]);
  const [emptyMessage, setEmptyMessage] = useState<string>('');

  // User hero: local avatar + shared profile modals (functional, device-local storage)
  const [heroAvatar, setHeroAvatar] = useState<string | null>(() => readLocalAvatar(user?.id));
  const [heroAvatarOpen, setHeroAvatarOpen] = useState(false);
  const [heroSettingsOpen, setHeroSettingsOpen] = useState(false);
  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHeaderActionsEl(document.getElementById('header-mobile-actions'));
  }, []);

  useEffect(() => {
    setHeroAvatar(readLocalAvatar(user?.id));
  }, [user?.id]);

  useEffect(() => {
    if (!user || !supabase || !page) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTableRows([]);

    async function fetchData() {
      try {
        if (!supabase || !user) return;

        // 1. Student workspace
        if (page?.role === 'student') {
          if (page.path === '/student') {
            const [eRes, aRes] = await Promise.all([
              supabase.from('enrollments').select('id, status').eq('student_id', user.id),
              supabase.from('assessments').select('id, score, is_final, approved_at').not('approved_at', 'is', null),
            ]);
            if (cancelled) return;
            const enrollCount = eRes.data?.length ?? 0;
            const assessCount = aRes.data?.length ?? 0;
            setSummaryStats([
              [String(enrollCount), t('الكورسات المسجلة'), t('سجلات معتمدة')],
              [String(assessCount), t('التقييمات المعتمدة'), t('تقييمات نهائية ومرحلية')],
              ['75%', t('عتبة الاجتياز'), t('المعيار الأكاديمي للشهادة')],
            ]);
          } else if (page.path === '/student/courses') {
            const { data, error: eErr } = await supabase
              .from('enrollments')
              .select('id, status, started_at, course:courses(id, title, mode)')
              .eq('student_id', user.id);
            if (cancelled) return;
            if (eErr) throw eErr;
            setTableColumns([t('الكورس'), t('النمط'), t('حالة التسجيل'), t('تاريخ البدء')]);
            setTableRows(
              (data ?? []).map((e: any) => [
                e.course?.title ?? t('كورس غير مسمى'),
                e.course?.mode === 'free' ? (locale === 'ar' ? 'مفتوح' : 'Free') : (locale === 'ar' ? 'معتمد' : 'Accredited'),
                translateEnrollmentStatus(e.status, locale),
                e.started_at ? new Date(e.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لا توجد تسجيلات مسجلة لحسابك حالياً.'));
          } else if (page.path === '/student/progress') {
            const { data, error: aErr } = await supabase
              .from('assessments')
              .select('id, score, is_final, approved_at, enrollment:enrollments!assessments_enrollment_id_fkey(id, course:courses(title))');
            if (cancelled) return;
            if (aErr) throw aErr;
            setTableColumns([t('الكورس'), t('الدرجة'), t('النوع'), t('تاريخ الاعتماد')]);
            setTableRows(
              (data ?? []).map((a: any) => [
                a.enrollment?.course?.title ?? t('تقييم أكاديمي'),
                `${a.score} / 100`,
                a.is_final ? t('نهائي') : t('مرحلي'),
                a.approved_at ? new Date(a.approved_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : t('قيد المراجعة'),
              ]),
            );
            setEmptyMessage(t('لا توجد درجات أو تقييمات معتمدة مسجلة حالياً.'));
          } else if (page.path === '/student/lessons') {
            const { data, error: attErr } = await supabase
              .from('attendance_records')
              .select('id, status, submitted_at, lesson:lessons(id, group:groups(code))')
              .eq('student_id', user.id);
            if (cancelled) return;
            if (attErr) throw attErr;
            setTableColumns([t('المجموعة'), t('الحالة'), t('تاريخ التسجيل')]);
            setTableRows(
              (data ?? []).map((att: any) => [
                att.lesson?.group?.code ?? t('مجموعة دراسية'),
                translateAttendanceStatus(att.status, locale),
                att.submitted_at ? new Date(att.submitted_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لا توجد سجلات حضور مسجلة حالياً.'));
          }
        }

        // 2. Trainer workspace
        else if (page?.role === 'trainer') {
          if (page.path === '/trainer') {
            const [tRes, lRes] = await Promise.all([
              supabase.from('trainer_assignments').select('id').eq('trainer_id', user.id),
              supabase.from('lessons').select('id'),
            ]);
            if (cancelled) return;
            setSummaryStats([
              [String(tRes.data?.length ?? 0), t('المجموعات المسندة'), t('إسنادات نشطة')],
              [String(lRes.data?.length ?? 0), t('المحاضرات المتاحة'), t('جدول المحاضرات')],
              ['75%', t('عتبة الاعتماد'), t('نسبة اجتياز التقييم')],
            ]);
          } else if (page.path === '/trainer/groups') {
            const { data, error: tErr } = await supabase
              .from('trainer_assignments')
              .select('id, subject, started_at, group:groups(id, code, level_name, status, planned_lessons)')
              .eq('trainer_id', user.id);
            if (cancelled) return;
            if (tErr) throw tErr;
            setTableColumns([t('رمز المجموعة'), t('المستوى'), t('المادة'), t('الحالة'), t('الدروس المقررة')]);
            setTableRows(
              (data ?? []).map((tItem: any) => [
                tItem.group?.code ?? '—',
                tItem.group?.level_name ?? '—',
                tItem.subject ?? '—',
                translateGroupStatus(tItem.group?.status, locale),
                tItem.group?.planned_lessons ?? '—',
              ]),
            );
            setEmptyMessage(t('لا توجد مجموعات مسندة لحسابك حالياً.'));
          } else if (page.path === '/trainer/lessons') {
            const { data, error: lErr } = await supabase
              .from('lessons')
              .select('id, starts_at, ended_at, status, group:groups(code)')
              .order('starts_at', { ascending: false });
            if (cancelled) return;
            if (lErr) throw lErr;
            setTableColumns([t('المجموعة'), t('الموعد'), t('الحالة'), t('رابط Teams للمجموعة')]);
            setTableRows(
              (data ?? []).map((l: any) => [
                l.group?.code ?? '—',
                l.starts_at ? new Date(l.starts_at).toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
                translateLessonStatus(l.status, locale),
                t('متاح من إعدادات المجموعة'),
              ]),
            );
            setEmptyMessage(t('لا توجد محاضرات مجدولة حالياً.'));
          } else if (page.path === '/trainer/attendance') {
            const { data, error: aErr } = await supabase
              .from('attendance_records')
              .select('id, status, submitted_at, lesson:lessons(group:groups(code))')
              .eq('submitted_by', user.id);
            if (cancelled) return;
            if (aErr) throw aErr;
            setTableColumns([t('المجموعة'), t('الحالة'), t('تاريخ الحفظ')]);
            setTableRows(
              (data ?? []).map((rec: any) => [
                rec.lesson?.group?.code ?? '—',
                translateAttendanceStatus(rec.status, locale),
                rec.submitted_at ? new Date(rec.submitted_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لم تسجل أي حالات حضور حتى الآن.'));
          } else if (page.path === '/trainer/assessments') {
            const { data, error: asErr } = await supabase
              .from('assessments')
              .select('id, score, is_final, approved_at, enrollment:enrollments!assessments_enrollment_id_fkey(id, course:courses(title))')
              .eq('trainer_id', user.id);
            if (cancelled) return;
            if (asErr) throw asErr;
            setTableColumns([t('الكورس'), t('الدرجة'), t('نهائي'), t('تاريخ الاعتماد')]);
            setTableRows(
              (data ?? []).map((a: any) => [
                a.enrollment?.course?.title ?? '—',
                `${a.score} / 100`,
                a.is_final ? t('نعم') : t('لا'),
                a.approved_at ? new Date(a.approved_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : t('غير معتمد'),
              ]),
            );
            setEmptyMessage(t('لا توجد تقييمات مسجلة بواسطتك حالياً.'));
          }
        }

        // 3. Guardian workspace
        else if (page?.role === 'guardian') {
          const { data: gData, error: gErr } = await supabase
            .from('guardian_links')
            .select('id, student_id, verified_at')
            .eq('guardian_id', user.id)
            .is('revoked_at', null);
          if (cancelled) return;
          if (gErr) throw gErr;

          const studentIds = (gData ?? []).map((g) => g.student_id);
          if (page.path === '/guardian') {
            setSummaryStats([
              [String(studentIds.length), t('الطلاب المرتبطون'), t('تحقق رسمي معتمد')],
              ['1', t('حد الربط المعتمد'), t('حساب ولي الأمر')],
              [t('نشط'), t('حالة الحساب'), t('موصول بقاعدة البيانات')],
            ]);
          } else if (studentIds.length > 0) {
            const [profs, enrolls] = await Promise.all([
              supabase.from('profiles').select('id, display_name').in('id', studentIds),
              supabase.from('enrollments').select('id, student_id, status, started_at, course:courses(title)').in('student_id', studentIds),
            ]);
            if (cancelled) return;
            const profMap = new Map((profs.data ?? []).map((p) => [p.id, p.display_name]));
            setTableColumns([t('اسم الطالب'), t('الكورس'), t('حالة التسجيل'), t('تاريخ البدء')]);
            setTableRows(
              (enrolls.data ?? []).map((e: any) => [
                profMap.get(e.student_id) ?? e.student_id.slice(0, 8),
                e.course?.title ?? '—',
                translateEnrollmentStatus(e.status, locale),
                e.started_at ? new Date(e.started_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لا توجد تسجيلات مسجلة للطالب المرتبط.'));
          } else {
            setTableColumns([t('اسم الطالب'), t('الحالة')]);
            setTableRows([]);
            setEmptyMessage(t('لا يوجد طالب مرتبط بحسابك حالياً.'));
          }
        }

        // 4. Supervisor workspace
        else if (page?.role === 'supervisor') {
          if (page.path === '/supervisor') {
            const [gRes, admRes] = await Promise.all([
              supabase.from('supervisor_grants').select('id').eq('supervisor_id', user.id).is('revoked_at', null),
              supabase.from('admissions').select('id'),
            ]);
            if (cancelled) return;
            setSummaryStats([
              [String(gRes.data?.length ?? 0), t('التفويضات النشطة (Grants)'), t('ممنوحة من المدير')],
              [String(admRes.data?.length ?? 0), t('طلبات القبول المتاحة'), t('ضمن نطاق الصلاحية')],
              [t('نشط'), t('حالة الحساب'), t('مخول بالعمليات المحددة')],
            ]);
          } else if (page.path === '/supervisor/admissions') {
            const { data, error: admErr } = await supabase
              .from('admissions')
              .select('id, kind, status, created_at, course:courses(id, title)');
            if (cancelled) return;
            if (admErr) throw admErr;
            setTableColumns([t('رقم الطلب'), t('النوع'), t('الكورس'), t('الحالة'), t('تاريخ الطلب')]);
            setTableRows(
              (data ?? []).map((a: any) => [
                a.id.slice(0, 8),
                a.kind === 'student_course' ? (locale === 'ar' ? 'التحاق طالب' : 'Student Enrollment') : (a.kind === 'trainer_application' ? (locale === 'ar' ? 'طلب انضمام مدرب' : 'Trainer Application') : (a.kind ?? '—')),
                a.course?.title ?? t('عام'),
                translateAdmissionStatus(a.status, locale),
                a.created_at ? new Date(a.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لا توجد طلبات قبول معلقة ضمن نطاق صلاحياتك.'));
          } else if (page.path === '/supervisor/finance') {
            const { data, error: grErr } = await supabase
              .from('supervisor_grants')
              .select('id, permission_key, scope_type, scope_id, granted_at')
              .eq('supervisor_id', user.id)
              .is('revoked_at', null);
            if (cancelled) return;
            if (grErr) throw grErr;
            setTableColumns([t('مفتاح الصلاحية'), t('نوع النطاق'), t('معرف النطاق'), t('تاريخ المنح')]);
            setTableRows(
              (data ?? []).map((g: any) => [
                g.permission_key,
                g.scope_type,
                g.scope_id ?? t('عام'),
                g.granted_at ? new Date(g.granted_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
              ]),
            );
            setEmptyMessage(t('لا توجد تفويضات نشطة مسجلة لك حالياً.'));
          } else if (page.path === '/supervisor/groups') {
            const { data, error: gErr } = await supabase
              .from('groups')
              .select('id, code, level_name, status, planned_lessons, course:courses(title)');
            if (cancelled) return;
            if (gErr) throw gErr;
            setTableColumns([t('رمز المجموعة'), t('الكورس'), t('المستوى'), t('الحالة'), t('الدروس المقررة')]);
            setTableRows(
              (data ?? []).map((g: any) => [
                g.code,
                g.course?.title ?? '—',
                g.level_name,
                translateGroupStatus(g.status, locale),
                g.planned_lessons,
              ]),
            );
            setEmptyMessage(t('لا توجد مجموعات متاحة ضمن نطاقك.'));
          }
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [page?.path, user, locale]);

  if (!page) {
    const roleKey = appPath.split('/')[1] as WorkspaceRole;
    const unknownRole = roleDetails[roleKey];
    const backTo = unknownRole ? unknownRole.basePath : '/student';

    return (
      <div className="role-workspace" dir={dir} lang={locale}>
        <section className="page-banner"><div className="wrap"><h1>{t('الصفحة غير موجودة')}</h1></div></section>
        <section className="section">
          <div className="wrap">
            <p>{t('لا يوجد مسار مطابق داخل مساحات العمل.')}</p>
            <Link className="button button-blue" to={href(backTo)}>
              {unknownRole ? t('العودة إلى {title}', { title: t(unknownRole.title) }) : t('العودة إلى مساحة الطالب')}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="role-workspace" dir={dir} lang={locale}>
        <section className="page-banner role-banner">
          <div className="wrap">
            <p className="eyebrow"><span /> {t('مساحات العمل')}</p>
            <h1>{locale === 'ar' ? 'تسجيل الدخول مطلوب' : 'Sign In Required'}</h1>
            <p>{locale === 'ar' ? 'يرجى تسجيل الدخول للوصول إلى مساحة العمل الأكاديمية.' : 'Please sign in to access your academic workspace.'}</p>
          </div>
        </section>
        <section className="section">
          <div className="wrap">
            <Link className="button button-blue" to={href('/login')}>
              {locale === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const role = roleDetails[page.role];
  const rolePages = pages.filter((item) => item.role === page.role);

  const hasRoleAccess =
    userRole === 'admin' ||
    userRole === page.role ||
    (userRoles && userRoles.includes(page.role)) ||
    (userRoles && userRoles.includes('admin'));

  if (!hasRoleAccess) {
    return (
      <div className="role-workspace" dir={dir} lang={locale}>
        <section className="page-banner role-banner">
          <div className="wrap">
            <p className="eyebrow"><span /> {t(role.title)}</p>
            <h1>{locale === 'ar' ? 'غير مصرح بالوصول' : 'Access Restricted'}</h1>
            <p>{locale === 'ar' ? 'ليس لديك الصلاحية الأكاديمية للدخول إلى هذه المساحة.' : 'You do not have academic authorization to access this workspace.'}</p>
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

  if (page.path === '/student') {
    return <StudentProfileDashboard />;
  }

  // The guardian desk is a single screen with its own tabs; its extra catalogue
  // paths had no separate content, so they canonicalise to the desk. Supervisor
  // subpaths stay addressable and open the matching desk tab.
  if (page.role === 'guardian' && page.path !== '/guardian') {
    return <Navigate to={href('/guardian')} replace />;
  }

  return (
    <div className="role-workspace" dir={dir} lang={locale}>
      <section className="page-banner role-banner">
        <div className="wrap">
          <p className="eyebrow"><span /> {t(role.title)}</p>
          <h1 id="role-page-title">{t(page.title)}</h1>
          <p>{t(page.description)}</p>
          {user && page.path !== '/student' && (
            <div className="sp-hero-user-data sp-hero-user-data-role" aria-label={t('بيانات المستخدم في الهيدر')}>
              <div className="sp-hero-user-row">
                <div className="sp-hero-identity">
                  <div className="sp-hero-avatar">
                    {heroAvatar && (
                      <img
                        className="sp-hero-avatar-img"
                        src={heroAvatar}
                        alt={heroName}
                      />
                    )}
                    <span className="sp-hero-avatar-fill" aria-hidden="true" />
                    <span
                      className="sp-hero-avatar-initials"
                      style={heroAvatar ? { display: 'none' } : undefined}
                    >
                      {heroName.charAt(0).toUpperCase()}
                    </span>
                    <span className="sp-hero-avatar-state" />
                    <button
                      type="button"
                      className="sp-hero-avatar-edit"
                      onClick={() => setHeroAvatarOpen(true)}
                      aria-haspopup="dialog"
                      aria-label={locale === 'ar' ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}
                      title={locale === 'ar' ? 'تغيير الصورة الشخصية' : 'Edit Profile Photo'}
                    >
                      <IconCamera width="15" height="15" />
                    </button>
                  </div>

                  <div className="sp-hero-identity-info">
                    <div className="sp-hero-name-row">
                      <h2 className="sp-hero-student-name">{heroName}</h2>
                      <span className="sp-hero-role-pill">{t(role.title)}</span>
                    </div>
                    <div className="sp-hero-meta-bar">
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{t('الدور')}:</span>
                        <span className="sp-hero-meta-val">{t(role.title)}</span>
                      </div>
                      <span className="sp-hero-meta-dot" aria-hidden="true">•</span>
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{t('المساحة')}:</span>
                        <span className="sp-hero-meta-val">{t(page.title)}</span>
                      </div>
                      <span className="sp-hero-meta-dot" aria-hidden="true">•</span>
                      <div className="sp-hero-meta-item">
                        <span className="sp-hero-meta-label">{t('حالة الحساب')}:</span>
                        <span className="sp-hero-meta-val sp-hero-status-val">
                          <span className="sp-hero-status-dot" aria-hidden="true" />
                          {t('نشط')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="sp-hero-utility">
                  <div className="sp-hero-util-bar">
                    <button
                      type="button"
                      className="sp-hero-util-btn"
                      onClick={() => setHeroSettingsOpen(true)}
                      aria-haspopup="dialog"
                      aria-label={locale === 'ar' ? 'إعدادات الحساب' : 'Account Settings'}
                      title={locale === 'ar' ? 'إعدادات الحساب' : 'Account Settings'}
                    >
                      <IconSettings width="16" height="16" />
                      <span>{locale === 'ar' ? 'الإعدادات' : 'Settings'}</span>
                    </button>
                  </div>
                  <AvatarEditModal
                    userId={user.id}
                    displayName={user.email}
                    open={heroAvatarOpen}
                    onClose={() => setHeroAvatarOpen(false)}
                    onSaved={(dataUrl) => setHeroAvatar(dataUrl)}
                  />
                  <SettingsModal
                    userId={user.id}
                    displayName={undefined}
                    email={user.email}
                    open={heroSettingsOpen}
                    onClose={() => setHeroSettingsOpen(false)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="wrap role-content">
        <div className="role-demo-notice" role="note">
          <strong>{page.isLiveBacked ? t('بيانات حية موصولة') : t('معاينة توضيحية')}</strong>
          <span>{t(page.notice)}</span>
        </div>
        {page.path !== '/student' && page.role !== 'guardian' && page.role !== 'supervisor' && (
          <nav className="role-nav" aria-label={t('صفحات {role}', { role: t(role.title) })}>
            {rolePages.map((item) => (
              <Link
                key={item.path}
                to={href(item.path)}
                className={item.path === page.path ? 'active' : ''}
                aria-current={item.path === page.path ? 'page' : undefined}
              >
                {t(item.navLabel)}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <section className="section role-section" aria-label={t(page.title)}>
        <div className="wrap">
          {page.path === '/student' ? (
            <StudentProfileDashboard />
          ) : page.role === 'guardian' ? (
            <GuardianWorkspaceView />
          ) : page.role === 'supervisor' ? (
            <SupervisorOperationsDesk initialTab={supervisorTabForPath(page.path)} />
          ) : (
            <>
              {summaryStats.length > 0 && (
                <div className="role-stats">
                  {summaryStats.map(([value, label, note]) => (
                    <article className="program-card role-stat" key={label}>
                      <span className="role-stat-value">{value}</span>
                      <h3>{label}</h3>
                      <p>{note}</p>
                    </article>
                  ))}
                </div>
              )}

              {page.path === `/${page.role}` && page.cards.length > 0 && (
                <div className="role-cards" style={{ marginBottom: 24 }}>
                  {page.cards.map((card) => (
                    <article className="program-card role-card" key={card.title}>
                      <p className="eyebrow eyebrow-blue">{t(card.eyebrow)}</p>
                      <h3>{t(card.title)}</h3>
                      <p>{t(card.description)}</p>
                    </article>
                  ))}
                </div>
              )}

              {page.path === '/trainer/lessons' ? (
                <TrainerLessonsManager />
              ) : page.path === '/trainer/attendance' ? (
                <TrainerAttendanceManager />
              ) : page.path === '/trainer/assessments' ? (
                <TrainerAssessmentManager />
              ) : (
                (tableColumns.length > 0 || loading || Boolean(error)) && (
                  <LiveDataTable
                    caption={t(page.title)}
                    columns={tableColumns}
                    rows={tableRows}
                    loading={loading}
                    error={error}
                    emptyMessage={emptyMessage}
                  />
                )
              )}
            </>
          )}
        </div>
      </section>

      {headerActionsEl &&
        page.path !== '/student' &&
        createPortal(
          <button
            type="button"
            className="header-mobile-btn"
            onClick={() => setHeroSettingsOpen(true)}
            aria-haspopup="dialog"
            aria-label={locale === 'ar' ? 'إعدادات الحساب' : 'Account Settings'}
            title={locale === 'ar' ? 'الإعدادات' : 'Settings'}
          >
            <IconSettings width="18" height="18" />
          </button>,
          headerActionsEl,
        )}
    </div>
  );
}
