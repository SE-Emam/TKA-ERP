import { FormEvent, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale, type LocalePair } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useAuth } from '../auth/AuthProvider';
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
  { id: 'overview', path: '/admin', label: 'نظرة عامة', title: 'لوحة الإدارة', description: 'ملخص لمساحات العمل الإدارية.' },
  { id: 'users', path: '/admin/users', label: 'المستخدمون والصلاحيات', title: 'المستخدمون والصلاحيات', description: 'الحسابات والأدوار وتفويضات المشرفين.' },
  { id: 'students', path: '/admin/students', label: 'الطلاب', title: 'إدارة الطلاب', description: 'سجل الطلاب وملخص حالات التسجيل.' },
  { id: 'admissions', path: '/admin/admissions', label: 'القبول', title: 'طلبات القبول', description: 'مراجعة طلبات التسجيل قبل تفعيل الطالب.' },
  { id: 'courses', path: '/admin/courses', label: 'البرامج والدورات', title: 'البرامج والدورات', description: 'كتالوج البرامج والدورات ومساراتها.' },
  { id: 'groups', path: '/admin/groups', label: 'المجموعات', title: 'المجموعات والتسكين', description: 'متابعة مجموعات الكورسات وقرارات التسكين.' },
  { id: 'finance', path: '/admin/finance', label: 'المالية', title: 'الاشتراكات والاستحقاقات', description: 'إدارة مالية للمخولين فقط وفق نطاق موثوق.' },
  { id: 'certificates', path: '/admin/certificates', label: 'الشهادات', title: 'الشهادات', description: 'مساحة الإدارة المخصصة للشهادات.' },
  { id: 'operations', path: '/admin/operations', label: 'الأعمال والأرشيف', title: 'الأعمال والأرشيف', description: 'سجل الأعمال الإدارية والأرشيف المقيد.' },
  { id: 'reports', path: '/admin/reports', label: 'التقارير', title: 'التقارير', description: 'ملخصات تشغيلية قابلة للمراجعة.' },
  { id: 'settings', path: '/admin/settings', label: 'الإعدادات', title: 'الإعدادات', description: 'حالة إعدادات المنصة والتكاملات.' },
];

const demoUsers = [
  ['حساب تجريبي 001', 'طالب', 'نشط — مثال', 'سجل اصطناعي'],
  ['حساب تجريبي 002', 'مدرب', 'نشط — مثال', 'سجل اصطناعي'],
  ['حساب تجريبي 003', 'مشرف', 'معلق — مثال', 'لا توجد صلاحيات حقيقية'],
  ['حساب تجريبي 004', 'ولي أمر', 'نشط — مثال', 'سجل اصطناعي'],
];

const demoStudents = [
  ['طالب تجريبي 001', 'Tech Makers', 'نشط — مثال', 'مجموعة تجريبية'],
  ['طالب تجريبي 002', 'Techno Math', 'بانتظار الموافقة — مثال', 'غير مسكن'],
  ['طالب تجريبي 003', 'Tech English', 'مكتمل — مثال', 'مجموعة تجريبية'],
];

const demoAdmissions = [
  ['طلب تجريبي 001', 'Tech Makers', 'بانتظار المراجعة — مثال', 'بيانات اختبار فقط'],
  ['طلب تجريبي 002', 'Techno Math', 'بانتظار المراجعة — مثال', 'بيانات اختبار فقط'],
  ['طلب تجريبي 003', 'Tech English', 'مقبول — مثال', 'بيانات اختبار فقط'],
];

const demoPrograms = [
  ['Tech Makers', 'برنامج من الوجهة العامة', 'المحتوى غير موصول'],
  ['Techno Math', 'برنامج من الوجهة العامة', 'المحتوى غير موصول'],
  ['Tech English', 'برنامج من الوجهة العامة', 'المحتوى غير موصول'],
  ['Digitalization', 'برنامج من الوجهة العامة', 'المحتوى غير موصول'],
  ['Free Courses', 'برنامج من الوجهة العامة', 'المحتوى غير موصول'],
];

const demoGroups = [
  ['مجموعة تجريبية 001', 'كورس توضيحي', 'غير موصولة', 'ستة طلاب شرط إنشاء المجموعة'],
  ['مجموعة تجريبية 002', 'كورس توضيحي', 'غير موصولة', 'رمز المجموعة يولده النظام'],
];

function countLabel(count: number): LocalePair {
  if (count === 1) return { ar: 'سجل توضيحي واحد', en: '1 demo record' };
  if (count === 2) return { ar: 'سجلان توضيحيان', en: '2 demo records' };
  if (count >= 3 && count <= 10) return { ar: `${count} سجلات توضيحية`, en: `${count} demo records` };
  return { ar: `${count} سجلًا توضيحيًا`, en: `${count} demo records` };
}

function DemoTable({
  caption,
  columns,
  rows,
  loading = false,
  error = null,
}: {
  caption: string;
  columns: string[];
  rows: string[][];
  loading?: boolean;
  error?: string | null;
}) {
  const { t, tr, locale } = useLocale();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const filteredRows = rows.filter((row) =>
    row.some((value) => value.toLocaleLowerCase().includes(query.toLocaleLowerCase())),
  );

  return (
    <div className="admin-table-card">
      <div className="admin-table-toolbar">
        <label htmlFor={searchId}>
          {t('بحث داخل بيانات العرض')}
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('اكتب كلمة للبحث')}
            disabled={loading}
          />
        </label>
        <span role="status">{loading ? (locale === 'ar' ? 'جارٍ التحميل…' : 'Loading…') : tr(countLabel(filteredRows.length))}</span>
      </div>
      <div className="admin-table-scroll" role="region" aria-label={t(caption)} tabIndex={0}>
        <table className="admin-table">
          <caption>{t(caption)}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {t(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [1, 2, 3].map((idx) => (
                <tr key={`skeleton-${idx}`} className="table-skeleton-row">
                  {columns.map((col, cIdx) => (
                    <td key={`skeleton-${idx}-${cIdx}`}>
                      <div className="table-skeleton-bar" style={{ width: `${60 + ((idx + cIdx) % 3) * 15}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : error ? (
              <tr>
                <td className="table-error-cell" colSpan={columns.length} role="alert">
                  ⚠️ {error}
                </td>
              </tr>
            ) : filteredRows.length > 0 ? (
              filteredRows.map((row) => (
                <tr key={row[0]}>
                  {row.map((value, index) => (
                    <td key={`${row[0]}-${index}`}>{t(value)}</td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td className="table-empty-cell" colSpan={columns.length}>
                  <span className="table-empty-icon" aria-hidden="true">📭</span>
                  <p className="table-empty-title">{locale === 'ar' ? 'لا توجد سجلات مطابقة' : 'No matching records'}</p>
                  <p className="table-empty-desc">
                    {query
                      ? (locale === 'ar' ? 'جرب تعديل مصطلح البحث للعثور على النتائج المطلوبة.' : 'Try adjusting your search terms to find what you are looking for.')
                      : (locale === 'ar' ? 'لا توجد بيانات متاحة في هذا الجدول حالياً.' : 'No data available in this table right now.')}
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DemoNotice() {
  const { t } = useLocale();
  return (
    <div className="admin-demo-notice" role="note">
      <strong>{t('وضع معاينة فقط')}</strong>
      <span>{t('كل السجلات والأرقام الظاهرة اصطناعية. لا توجد مصادقة أو بيانات حقيقية موصولة، ولا تحفظ هذه الواجهة أي تغييرات.')}</span>
    </div>
  );
}

function Overview() {
  const { t } = useLocale();
  const metrics = [
    ['12', 'طلبات قيد المراجعة', 'رقم اصطناعي للمعاينة'],
    ['39', 'طلاب نشطون', 'رقم اصطناعي للمعاينة'],
    ['5', 'برامج ظاهرة', 'أسماء من الوجهة العامة'],
    ['3', 'مساحات مراجعة', 'لا تمثل صلاحيات فعلية'],
  ];

  return (
    <>
      <div className="admin-stats">
        {metrics.map(([value, label, note]) => (
          <article className="program-card admin-stat" key={label}>
            <span className="admin-stat-value">{value}</span>
            <h3>{t(label)}</h3>
            <p>{t(note)}</p>
          </article>
        ))}
      </div>
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('حالة التنفيذ')}</p>
          <h3>{t('البيانات الخلفية')}</h3>
          <p>{t('توجد مهاجرة محلية موثقة، لكن التطبيق لا يتصل حتى الآن بمصادقة أو API/RPC موثوق. لذلك تظل هذه اللوحة نموذجًا بصريًا.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('قاعدة صلاحيات')}</p>
          <h3>{t('التفويض غير مفعل')}</h3>
          <p>{t('لا تمنح صفة المشرف وصولًا عامًا. قائمة الصلاحيات ونطاقاتها تحتاج اعتمادًا، ويجب فرضها في الخادم وقاعدة البيانات.')}</p>
        </article>
      </div>
    </>
  );
}

function UsersPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('قائمة صلاحيات المشرف ونطاقاتها غير معتمدة بعد؛ لذلك لا توجد مفاتيح grants أو أدوات منح/سحب في هذه المعاينة.')} />
      <DemoTable caption="حسابات اصطناعية للمعاينة" columns={['الحساب', 'الدور', 'الحالة', 'ملاحظة']} rows={demoUsers} />
    </>
  );
}

function StudentsPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('لا تعرض المعاينة الرقم القومي أو بيانات اتصال أو معلومات مالية. إدارة السجلات تتطلب اتصالًا موثوقًا وتفويضًا على مستوى الخادم.')} />
      <DemoTable caption="سجلات طلاب اصطناعية للمعاينة" columns={['الطالب', 'البرنامج', 'حالة التسجيل', 'التسكين']} rows={demoStudents} />
    </>
  );
}

function AdmissionsPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('حالات الطلب المعروضة للتوضيح فقط. لا يمكن قبول الطلب أو رفضه قبل وجود خدمة موثوقة تسجل القرار وتدققه.')} />
      <DemoTable caption="طلبات قبول اصطناعية للمعاينة" columns={['الطلب', 'البرنامج', 'الحالة', 'البيانات']} rows={demoAdmissions} />
    </>
  );
}

function CoursesPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('الأسماء أدناه من روابط البرامج العامة الحالية، وليست سجلات مقررات محفوظة أو أسعارًا معتمدة.')} />
      <DemoTable caption="أسماء البرامج العامة للمعاينة" columns={['البرنامج', 'المصدر', 'حالة الربط']} rows={demoPrograms} />
    </>
  );
}

function GroupsPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('لا تنشئ المعاينة مجموعات أو تنقل طلابًا. الإنشاء يتطلب ستة طلاب مسجلين؛ وأي استثناء يحتاج توثيق رغبة الإدارة.')} />
      <DemoTable caption="أمثلة توضيحية للمجموعات" columns={['المجموعة', 'الكورس', 'الحالة', 'ملاحظة']} rows={demoGroups} />
    </>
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
        <p>{t('لا يرفع النظام الحجب تلقائيًا بعد السداد. لا توجد سجلات مالية في المعاينة.')}</p>
      </article>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('حالة التفويض')}</p>
        <h3>{t('لا توجد خدمة موصولة')}</h3>
        <p>{t('كل إجراء مالي يتطلب grant ونطاقًا وحالة حساب صحيحة وتدقيقًا خادميًا.')}</p>
      </article>
    </div>
  );
}

function CertificatesPage() {
  const { t } = useLocale();
  const { user } = useAuth();
  const [eligible, setEligible] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleForm, setGoogleForm] = useState({ Name: '', ID: '', Date: '', Program: '', Level: '', MK: '' });
  const [googleResult, setGoogleResult] = useState<string | null>(null);

  async function load() {
    if (!supabase) return;
    setError(null);
    const { data: e, error: eErr } = await supabase
      .from('assessments')
      .select('id, student_id, course_id, score, is_final, approved_at')
      .eq('is_final', true)
      .gte('score', 75)
      .not('approved_at', 'is', null);
    if (eErr) { setError(eErr.message); return; }
    setEligible(e ?? []);
  }

  useEffect(() => { load(); }, [user]);

  async function issue(assessmentId: string) {
    if (!supabase || !user) return;
    setBusy(true);
    // Trigger Google AutoCrat (best-effort; script may require login).
    try {
      const { data, error } = await supabase.functions.invoke('issue-certificate-google', { body: { assessment_id: assessmentId } });
      if (error) setError(error.message);
      else setGoogleResult(JSON.stringify(data));
    } catch (e) { setError(String(e)); }
    setBusy(false);
  }

  async function submitGoogle(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setGoogleResult(null);
    const { data, error } = await supabase.functions.invoke('issue-certificate-google', { body: googleForm });
    setBusy(false);
    if (error) { setGoogleResult('error: ' + error.message); return; }
    setGoogleResult(JSON.stringify(data));
  }

  return (
    <>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t(' certificates — external (Google)')}</p>
        <h3>{t('وحدة الشهادات (Google AutoCrat)')}</h3>
        <p>{t('الشهادات تُخزّن في Google Drive/Sheets (AutoCrat). النظام here triggers issuance and queries lookup. لا تُخزّن في Supabase.')}</p>
      </article>
      {error && <p role="alert">{error}</p>}
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <h3>{t('تقييمات مؤهلة (≥75، معتمدة، final)')}</h3>
          {eligible.length === 0 && <p>{t('لا توجد تقييمات مؤهلة.')}</p>}
          <ul>
            {eligible.map((a: any) => (
              <li key={a.id}>
                {a.id.slice(0, 8)} — score {a.score}
                <button className="button button-blue" style={{ marginLeft: 8 }} disabled={busy} onClick={() => issue(a.id)}>
                  {t('إصدار (Google)')}
                </button>
              </li>
            ))}
          </ul>
        </article>
        <article className="program-card admin-info-card">
          <h3>{t('Google AutoCrat (form to send data)')}</h3>
          <p>{t('يرسل بيانات الطالب/الكورس إلى Apps Script exec URL.')}</p>
          <form className="panel-form" onSubmit={submitGoogle}>
            <label>{t('الاسم (Name - إنجليزي فقط):')}<input value={googleForm.Name} onChange={(e) => setGoogleForm({ ...googleForm, Name: e.target.value })} /></label>
            <label>{t('رقم الهوية (ID - 14 رقمًا):')}<input value={googleForm.ID} onChange={(e) => setGoogleForm({ ...googleForm, ID: e.target.value })} /></label>
            <label>{t('التاريخ (شهر، سنة):')}<input type="month" value={googleForm.Date} onChange={(e) => setGoogleForm({ ...googleForm, Date: e.target.value })} /></label>
            <label>{t('البرنامج:')}<select value={googleForm.Program} onChange={(e) => setGoogleForm({ ...googleForm, Program: e.target.value })}><option value="">اختر...</option><option>MIT Scrath</option><option>MIT AppInventor</option><option>Python</option><option>AI Advanced</option><option>ICDL</option></select></label>
            <label>{t('المستوى:')}<select value={googleForm.Level} onChange={(e) => setGoogleForm({ ...googleForm, Level: e.target.value })}><option value="">اختر...</option><option>Level One</option><option>Level Two</option><option>Level Three</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
            <label>{t('MK (كود التسجيل):')}<select value={googleForm.MK} onChange={(e) => setGoogleForm({ ...googleForm, MK: e.target.value })}><option value="">اختر...</option><option>AU</option><option>BT</option><option>CK</option><option>DA</option><option>TKA</option><option>Eg</option></select></label>
            {googleResult && <p className="form-message">{googleResult}</p>}
            <button className="button button-blue" type="submit" disabled={busy}>{t('إرسال إلى Google')}</button>
          </form>
        </article>
      </div>
    </>
  );
}

function OperationsPage() {
  const { t } = useLocale();
  return (
    <div className="admin-content-grid">
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('سجل الأعمال')}</p>
        <h3>{t('لا توجد أحداث موصولة')}</h3>
        <p>{t('الإجراءات الإدارية الحساسة تتطلب audit موثوقًا؛ لا تسجل هذه المعاينة أي أحداث.')}</p>
      </article>
      <article className="program-card admin-info-card">
        <p className="eyebrow eyebrow-blue">{t('الأرشيف')}</p>
        <h3>{t('الوصول مقيد')}</h3>
        <p>{t('الأرشفة أو الحذف النهائي لا ينفذان هنا، ويتطلبان صلاحيات وسياسة احتفاظ معتمدتين.')}</p>
      </article>
    </div>
  );
}

function ReportsPage() {
  const { t } = useLocale();
  return (
    <>
      <StatusPanel kind="empty" message={t('الأرقام في لوحة الإدارة تجريبية ولا تنتج تقارير من قاعدة البيانات. التصدير والتنزيل غير متاحين.')} />
      <div className="admin-content-grid">
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('مصدر التقرير')}</p>
          <h3>{t('غير موصول')}</h3>
          <p>{t('لا توجد استعلامات تطبيقية موثوقة أو سياسات تشغيلية معتمدة لإنتاج تقرير حي.')}</p>
        </article>
        <article className="program-card admin-info-card">
          <p className="eyebrow eyebrow-blue">{t('الخصوصية')}</p>
          <h3>{t('لا بيانات شخصية')}</h3>
          <p>{t('لن تُنشأ تقارير ببيانات طلاب حقيقية قبل اعتماد التفويض والحد الأدنى من الحقول لكل دور.')}</p>
        </article>
      </div>
    </>
  );
}

function SettingsPage() {
  const { t } = useLocale();
  const settings = [
    ['تسجيل الدخول', 'غير موصول بالتطبيق'],
    ['قاعدة البيانات', 'مهاجرة محلية؛ لا اتصال مستضاف مثبت'],
    ['الرسائل', 'لا يوجد مزود معتمد للإرسال'],
    ['التوقيت التشغيلي', 'قرار مفتوح'],
    ['تكامل Google للشهادات', 'مؤجل للمراجعة والمرحلة الأخيرة'],
  ];

  return (
    <>
      <StatusPanel kind="empty" message={t('هذه حالة توثيقية وليست إعدادات قابلة للتغيير. لا تُخزن هذه الصفحة أي قيمة.')} />
      <div className="admin-settings-list">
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
      supabase.from('groups').select('id', { count: 'exact', head: true }),
    ]).then(([p, e, a, g]) => {
      if (cancelled) return;
      if (p.error || e.error || a.error || g.error) {
        setLiveError((p.error || e.error || a.error || g.error)!.message);
        return;
      }
      setLiveCounts({ profiles: p.count ?? 0, enrollments: e.count ?? 0, admissions: a.count ?? 0, groups: g.count ?? 0 });
    });
    return () => { cancelled = true; };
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
            <p>{t('المسار المطلوب ليس ضمن صفحات المعاينة الإدارية.')}</p>
          </div>
        </section>
        <div className="wrap admin-content">
          <DemoNotice />
          <Link className="button button-blue" to={href('/admin')}>{t('العودة للوحة الإدارة')}</Link>
        </div>
      </div>
    );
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
        <DemoNotice />
        <nav className="admin-nav" aria-label={t('صفحات النظام الإداري')}>
          {pages.map((item) => (
            <Link
              key={item.id}
              className={item.id === page.id ? 'active' : ''}
              to={href(item.path)}
              aria-current={item.id === page.id ? 'page' : undefined}
            >
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </div>

      <div className="wrap admin-content" style={{ paddingTop: 0 }}>
        <div className="role-table-card" style={{ marginTop: 18 }}>
          <h3>{t('بيانات حية (Supabase)')}</h3>
          {!user && <p>{t('سجّل الدخول لعرض الإحصاءات.')}</p>}
          {user && liveError && <p role="alert">{liveError}</p>}
          {user && liveCounts && (
            <ul>
              <li>{t('الملفات')}: {liveCounts.profiles}</li>
              <li>{t('التسجيلات')}: {liveCounts.enrollments}</li>
              <li>{t('طلبات القبول')}: {liveCounts.admissions}</li>
              <li>{t('المجموعات')}: {liveCounts.groups}</li>
            </ul>
          )}
        </div>
      </div>
      <section className="section admin-section" aria-labelledby="admin-section-title">
        <div className="wrap">
          <div className="section-heading admin-section-heading">
            <div>
              <p className="eyebrow eyebrow-blue"><span />{t('معاينة الواجهة')}</p>
              <h2 id="admin-section-title">{t(page.title)}</h2>
            </div>
            {page.id !== 'overview' && (
              <Link className="button button-blue" to={href('/admin')}>{t('العودة للوحة الإدارة')}</Link>
            )}
          </div>

          {page.id === 'overview' && <Overview />}
          {page.id === 'users' && <UsersPage />}
          {page.id === 'students' && <StudentsPage />}
          {page.id === 'admissions' && <AdmissionsPage />}
          {page.id === 'courses' && <CoursesPage />}
          {page.id === 'groups' && <GroupsPage />}
          {page.id === 'finance' && <FinancePage />}
          {page.id === 'certificates' && <CertificatesPage />}
          {page.id === 'operations' && <OperationsPage />}
          {page.id === 'reports' && <ReportsPage />}
          {page.id === 'settings' && <SettingsPage />}
        </div>
      </section>
    </div>
  );
}
