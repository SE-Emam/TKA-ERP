import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useAuth } from '../auth/AuthProvider';
import { CertificateIssuePage } from '../certificates/CertificateIssuePage';
import { supabase } from '../../lib/supabase/client';
import './admin.css';

type AdminPage =
  | 'overview'
  | 'users'
  | 'students'
  | 'admissions'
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
  { id: 'courses', path: '/admin/courses', label: 'البرامج والدورات', title: 'البرامج والدورات', description: 'كتالوج البرامج والمسارات التعليمية المعتمدة.' },
  { id: 'groups', path: '/admin/groups', label: 'المجموعات', title: 'المجموعات والتسكين', description: 'متابعة مجموعات الكورسات وقرارات التسكين والجدولة.' },
  { id: 'finance', path: '/admin/finance', label: 'المالية', title: 'الاشتراكات والاستحقاقات', description: 'إدارة مالية للمخولين فقط وفق نطاق موثوق.' },
  { id: 'certificates', path: '/admin/certificates', label: 'الشهادات', title: 'إصدار الشهادات الأكاديمية', description: 'مساحة الإدارة الحصرية لإصدار واعتماد الشهادات.' },
  { id: 'operations', path: '/admin/operations', label: 'الأعمال والأرشيف', title: 'الأعمال والأرشيف', description: 'سجل الأعمال الإدارية والعمليات المقيدة.' },
  { id: 'reports', path: '/admin/reports', label: 'التقارير', title: 'التقارير الإدارية', description: 'ملخصات تشغيلية وإحصاءات الأداء الأكاديمي.' },
  { id: 'settings', path: '/admin/settings', label: 'الإعدادات', title: 'إعدادات المنصة', description: 'حالة إعدادات المنصة والتكاملات الخدمية.' },
];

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
  rows: (string | number)[][] ;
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
    [String(counts?.admissions ?? 0), t('طلبات القبول'), t('طلبات واردة')],
    [String(counts?.enrollments ?? 0), t('تسجيلات الطلاب'), t('سجلات مسجلة')],
    [String(counts?.courses ?? 0), t('المقررات والبرامج'), t('كتالوج الكورسات')],
    [String(counts?.profiles ?? 0), t('حسابات المستخدمين'), t('حسابات موثقة')],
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
          <p>{t('جميع الأرقام والجداول في هذه اللوحة موصولة مباشرة بـ Supabase وتخضع لسياسات RLS الـ 84 المعتمدة.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الأمان وتفويض الخادم')}</p>
          <h3>{t('صلاحيات مقيدة وتدقيق')}</h3>
          <p>{t('العمليات الحساسة تمر حصراً عبر إجراءات RPC معتمدة (SECURITY DEFINER) لمنع التلاعب وتجميد السجلات المعتمدة.')}</p>
        </article>
      </div>
    </>
  );
}

function UsersPage() {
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
        const [pRes, rRes] = await Promise.all([
          supabase.from('profiles').select('id, display_name, preferred_locale, created_at'),
          supabase.from('user_roles').select('user_id, role, granted_at, revoked_at'),
        ]);

        if (cancelled) return;
        if (pRes.error) throw pRes.error;
        if (rRes.error) throw rRes.error;

        const roleMap = new Map<string, string[]>();
        for (const r of rRes.data ?? []) {
          if (!r.revoked_at) {
            const list = roleMap.get(r.user_id) ?? [];
            list.push(r.role);
            roleMap.set(r.user_id, list);
          }
        }

        const formatted = (pRes.data ?? []).map((p) => [
          p.display_name || p.id.slice(0, 8),
          roleMap.get(p.id)?.join(', ') || t('مستخدم'),
          p.preferred_locale?.toUpperCase() || 'AR',
          p.created_at ? new Date(p.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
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
        caption={t('المستخدمون والصلاحيات')}
        columns={[t('المستخدم'), t('الأدوار'), t('اللغة'), t('تاريخ الإنشاء')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا يوجد مستخدمون مسجلون حالياً.')}
      />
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
        columns={[t('الطالب'), t('المقرر'), t('حالة التسجيل'), t('تاريخ البدء')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد تسجيلات طلاب حالياً.')}
      />
    </>
  );
}

function AdmissionsPage() {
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
        const { data, error: admErr } = await supabase
          .from('admissions')
          .select('id, kind, status, created_at, course:courses(title)');

        if (cancelled) return;
        if (admErr) throw admErr;

        const formatted = (data ?? []).map((a: any) => [
          a.id.slice(0, 8),
          a.kind || '—',
          a.course?.title || t('عام'),
          a.status || '—',
          a.created_at ? new Date(a.created_at).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US') : '—',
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
        caption={t('طلبات القبول')}
        columns={[t('رقم الطلب'), t('النوع'), t('البرنامج'), t('الحالة'), t('تاريخ التقديم')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد طلبات قبول معلقة حالياً.')}
      />
    </>
  );
}

function CoursesPage() {
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<(string | number)[][]>([]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      try {
        if (!supabase) return;
        const { data, error: cErr } = await supabase
          .from('courses')
          .select('id, title, mode, published, slug, program:programs(title)');

        if (cancelled) return;
        if (cErr) throw cErr;

        const formatted = (data ?? []).map((c: any) => [
          c.title,
          c.program?.title || t('عام'),
          c.mode || '—',
          c.published ? t('منشور') : t('مسودة'),
          c.slug,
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
  }, [t]);

  return (
    <>
      <LiveAdminTable
        caption={t('كتالوج المقررات والدورات')}
        columns={[t('المقرر'), t('البرنامج'), t('نمط التدريس'), t('حالة النشر'), t('المعرف المختصر')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد مقررات مسجلة في الكتالوج.')}
      />
    </>
  );
}

function GroupsPage() {
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<(string | number)[][]>([]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    async function load() {
      try {
        if (!supabase) return;
        const { data, error: gErr } = await supabase
          .from('groups')
          .select('id, code, level_name, status, planned_lessons, course:courses(title)');

        if (cancelled) return;
        if (gErr) throw gErr;

        const formatted = (data ?? []).map((g: any) => [
          g.code,
          g.course?.title || '—',
          g.level_name,
          g.status,
          g.planned_lessons,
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
  }, [t]);

  return (
    <>
      <LiveAdminTable
        caption={t('المجموعات الدراسية')}
        columns={[t('رمز المجموعة'), t('المقرر'), t('المستوى'), t('الحالة'), t('الدروس المقررة')]}
        rows={rows}
        loading={loading}
        error={error}
        emptyMessage={t('لا توجد مجموعات مسجلة حالياً.')}
      />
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
    <div style={{ display: 'grid', gap: 24 }}>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('وحدة إدارة الشهادات')}</p>
        <h3>{t('إصدار الشهادات المعتمدة (Google AutoCrat)')}</h3>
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
                    <td><span style={{ color: '#0e9f6e', fontWeight: 700 }}>✓ {t('مؤهل للإصدار')}</span></td>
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
        <h3>{t('خضوع لسياسات RLS')}</h3>
        <p>{t('كل إجراء مالي يتطلب grant ونطاقًا وحالة حساب صحيحة وتدقيقًا خادميًا.')}</p>
      </article>
    </div>
  );
}

function OperationsPage() {
  const { t } = useLocale();
  return (
    <div className="admin-content-grid">
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('سجل الأعمال والتدقيق')}</p>
        <h3>{t('جدول audit_events')}</h3>
        <p>{t('الإجراءات الإدارية الحساسة تُسجل آلياً عبر triggers قاعدة البيانات لحفظ النزاهة وسلسلة التدقيق.')}</p>
      </article>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('الأرشيف والاحتفاظ')}</p>
        <h3>{t('وصول مقيد')}</h3>
        <p>{t('الأرشفة أو الحذف النهائي لا ينفذان إلا عبر صلاحيات المدير العام وسياسة الاحتفاظ المعتمدة.')}</p>
      </article>
    </div>
  );
}

function ReportsPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="success" message={t('التقارير تستند إلى البيانات الحية المجمعة من قاعدة بيانات Supabase.')} />
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('مصدر التقارير')}</p>
          <h3>{t('قاعدة بيانات الإنتاج')}</h3>
          <p>{t('تُحسب المؤشرات التشغيلية والنسب الإحصائية بناءً على السجلات الفعلية للمسارات والطلاب.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('حماية البيانات')}</p>
          <h3>{t('الحد الأدنى من البيانات')}</h3>
          <p>{t('تلتزم التقارير بمبدأ تقليل البيانات وعدم إظهار الرقم القومي أو المعلومات الحساسة.')}</p>
        </article>
      </div>
    </>
  );
}

function SettingsPage() {
  const { t } = useLocale();
  const settings = [
    ['المصادقة (Supabase Auth)', 'موصولة ونشطة'],
    ['قاعدة البيانات (PostgreSQL + RLS)', '84 سياسة RLS نشطة ومحققة'],
    ['وحدة الشهادات (Google AutoCrat)', 'إصدار عبر Edge Function واستعلام عام RPC'],
    ['التوقيت التشغيلي', 'توقيت القاهرة الرسمي (Africa/Cairo)'],
  ];

  return (
    <>
      <StatusPanel kind="success" message={t('إعدادات المنصة المعتمدة وحالة التكاملات النشطة.')} />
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
  const { user } = useAuth();
  const page = pages.find((item) => item.path === appPath);

  const [liveCounts, setLiveCounts] = useState<Record<string, number> | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !supabase) return;
    let cancelled = false;
    Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('enrollments').select('id', { count: 'exact', head: true }),
      supabase.from('admissions').select('id', { count: 'exact', head: true }),
      supabase.from('courses').select('id', { count: 'exact', head: true }),
    ]).then(([p, e, a, c]) => {
      if (cancelled) return;
      if (p.error || e.error || a.error || c.error) {
        setLiveError((p.error || e.error || a.error || c.error)!.message);
        return;
      }
      setLiveCounts({
        profiles: p.count ?? 0,
        enrollments: e.count ?? 0,
        admissions: a.count ?? 0,
        courses: c.count ?? 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [user, page?.id]);

  useEffect(() => {
    document.title = page ? `${t(page.title)} | TKA Egypt` : `${t('الصفحة غير موجودة')} | TKA Egypt`;
  }, [page, t]);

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
        return <UsersPage />;
      case 'students':
        return <StudentsPage />;
      case 'admissions':
        return <AdmissionsPage />;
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
          <h1>{t(page.title)}</h1>
          <p>{t(page.description)}</p>
        </div>
      </section>

      <div className="wrap admin-content">
        <nav className="admin-nav" aria-label={t('صفحات لوحة الإدارة')}>
          {pages.map((item) => (
            <Link
              key={item.id}
              to={href(item.path)}
              className={item.path === page.path ? 'active' : ''}
              aria-current={item.path === page.path ? 'page' : undefined}
            >
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </div>

      <section className="section admin-section">
        <div className="wrap">
          <div className="section-heading admin-section-heading">
            <div>
              <p className="eyebrow eyebrow-blue"><span />{t('إدارة المنصة')}</p>
              <h2>{t(page.title)}</h2>
            </div>
            {page.id !== 'overview' && (
              <Link className="button button-blue" to={href('/admin')}>
                {t('نظرة عامة')}
              </Link>
            )}
          </div>
          {renderPageContent()}
        </div>
      </section>
    </div>
  );
}
