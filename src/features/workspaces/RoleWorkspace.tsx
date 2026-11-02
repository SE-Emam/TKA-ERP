import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../../lib/supabase/client';
import './role-workspaces.css';

type WorkspaceRole = 'student' | 'trainer' | 'guardian' | 'supervisor';

interface WorkspacePage {
  path: string;
  role: WorkspaceRole;
  navLabel: string;
  title: string;
  description: string;
  notice: string;
  cards: { eyebrow: string; title: string; description: string }[];
  columns?: string[];
  rows?: string[][];
}

const pages: WorkspacePage[] = [
  {
    path: '/student',
    role: 'student',
    navLabel: 'الرئيسية',
    title: 'مساحة الطالب',
    description: 'ملخص تسجيلاتك الدراسية وتقدمك الأكاديمي.',
    notice: 'هذه معاينة ببيانات اصطناعية. لا تعرض مجموعة أو محاضرة حقيقية ولا تمنح دخولًا إلى محتوى دراسي.',
    cards: [
      { eyebrow: 'التسجيلات', title: 'الكورسات المسجلة', description: 'تظهر التسجيلات بعد ربط الحساب بخدمة موثوقة.' },
      { eyebrow: 'التقدم', title: 'المستوى والتقييمات', description: 'النتيجة المعتمدة وسجل المحاولات فقط.' },
      { eyebrow: 'المحاضرات', title: 'المحاضرة المؤهلة التالية', description: 'يُتحقق من العضوية وحالة الرابط قبل إظهار الدخول.' },
    ],
  },
  {
    path: '/student/courses',
    role: 'student',
    navLabel: 'كورساتي',
    title: 'كورساتي وتسجيلاتي',
    description: 'سجل الكورسات وحالة كل تسجيل.',
    notice: 'لا توجد تسجيلات فعلية موصولة بهذا العرض.',
    cards: [{ eyebrow: 'حالة الوصول', title: 'التفعيل من الخدمة الموثوقة', description: 'لا يفتح محتوى الكورس قبل الحالة التي تسمح بها قواعده.' }],
    columns: ['الكورس', 'حالة التسجيل', 'التقدم'],
    rows: [['سجل تجريبي 001', 'بيانات توضيحية فقط', 'غير متاح']],
  },
  {
    path: '/student/lessons',
    role: 'student',
    navLabel: 'المحاضرات',
    title: 'المحاضرات',
    description: 'محاضرات المجموعة التي تسمح حالتها بالوصول.',
    notice: 'لا نعرض روابط اجتماعات. يتطلب فتح المحاضرة عضوية نشطة ورابطًا فعّالًا وتحققًا من الحالة عبر الخادم.',
    cards: [{ eyebrow: 'الدخول', title: 'لا يوجد رابط متاح في المعاينة', description: 'لا يُنشأ حضور تلقائي من Jitsi؛ تسجيل الحضور مسؤولية المدرب.' }],
  },
  {
    path: '/student/progress',
    role: 'student',
    navLabel: 'التقدم والتقييم',
    title: 'التقدم والتقييمات',
    description: 'نتائج التقييمات المعتمدة ومسار المستوى.',
    notice: 'النتائج غير موصولة. لا تعرض المعاينة درجاتًا أو قرارات انتقال لطالب.',
    cards: [
      { eyebrow: 'حد الاجتياز', title: '75% للتقييم النهائي', description: 'يُحفظ الاعتماد النهائي للمدرب ولا يعدله مستخدم آخر.' },
      { eyebrow: 'إعادة التقييم', title: 'محاولة جديدة بسجل مستقل', description: 'لا تستبدل المحاولة الجديدة سجل التقييم السابق.' },
    ],
  },
  {
    path: '/student/notifications',
    role: 'student',
    navLabel: 'الإشعارات',
    title: 'إشعارات الطالب',
    description: 'حالة إشعارات الدراسة والتسجيل والتنبيهات المالية.',
    notice: 'لا تُرسل هذه المعاينة بريدًا أو WhatsApp ولا تعرض مبلغًا أو استحقاقًا فعليًا.',
    cards: [{ eyebrow: 'التسليم', title: 'قناة الإشعار غير موصولة', description: 'تظل حالة الإشعار منفصلة عن حالة التسجيل أو الدفع.' }],
  },
  {
    path: '/student/profile',
    role: 'student',
    navLabel: 'الملف الشخصي',
    title: 'الملف الشخصي للطالب',
    description: 'عرض الملف الشخصي وفق الحقول المعتمدة.',
    notice: 'حقول الملف القابلة للتعديل وسياسة الخصوصية تحتاج اعتمادًا قبل ربط بيانات فعلية.',
    cards: [{ eyebrow: 'البيانات الشخصية', title: 'غير معروضة', description: 'لا رقم قومي أو هاتف أو مستندات في المعاينة.' }],
  },
  {
    path: '/trainer',
    role: 'trainer',
    navLabel: 'الرئيسية',
    title: 'مساحة المدرب',
    description: 'ملخص المجموعات والمواد المسندة والمهام التعليمية.',
    notice: 'بيانات تجريبية فقط. يجب تقييد كل قراءة وكتابة بإسناد المدرب للمجموعة والمادة.',
    cards: [
      { eyebrow: 'الإسناد', title: 'مجموعاتي المسندة', description: 'تظهر المجموعات والطلاب ضمن إسناد موثوق فقط.' },
      { eyebrow: 'المحاضرات', title: 'الجدولة والرابط', description: 'الرابط يضيفه المدرب بعد إنشاء غرفة Jitsi بنفسه.' },
      { eyebrow: 'التقييم', title: 'الحضور والنتائج', description: 'المدرب يعتمد السجل؛ لا يُعدّل الاعتماد لاحقًا.' },
    ],
  },
  {
    path: '/trainer/groups',
    role: 'trainer',
    navLabel: 'المجموعات',
    title: 'مجموعات المدرب',
    description: 'المجموعات المرتبطة بإسنادات المدرب.',
    notice: 'لا توجد مجموعات فعلية موصولة. الاطلاع خارج الإسناد ممنوع حتى لو عُرف معرّف المجموعة.',
    cards: [{ eyebrow: 'النطاق', title: 'الإسناد يحدد الوصول', description: 'لكل مدرب مادة أو تخصص محدد ضمن المجموعة.' }],
    columns: ['المجموعة', 'المادة المسندة', 'الحالة'],
    rows: [['مجموعة تجريبية 001', 'مثال توضيحي', 'غير موصولة']],
  },
  {
    path: '/trainer/lessons',
    role: 'trainer',
    navLabel: 'المحاضرات',
    title: 'محاضرات المدرب',
    description: 'المحاضرات ومواعيدها وروابطها ضمن الإسناد.',
    notice: 'لا تُنشأ غرفة Jitsi أو تُرسل روابط من هذه الواجهة. لا يظهر رابط حقيقي في وضع المعاينة.',
    cards: [{ eyebrow: 'حالة الرابط', title: 'لا توجد محاضرة فعالة', description: 'يُنهي المدرب الجلسة ويعطّل الرابط عند انتهائها.' }],
  },
  {
    path: '/trainer/attendance',
    role: 'trainer',
    navLabel: 'الحضور',
    title: 'الحضور والغياب',
    description: 'سجل حضور كل طالب لكل محاضرة.',
    notice: 'لا يحفظ هذا النموذج حضورًا. الحالات المعتمدة: حاضر، غائب، معتذر؛ ولا يُنشئ Jitsi حضورًا تلقائيًا.',
    cards: [
      { eyebrow: 'الاعتذار', title: 'حد أقصى ثلاثة أعذار للمستوى', description: 'تُطبق القاعدة من خلال الخدمة الموثوقة عند حفظ السجل.' },
      { eyebrow: 'الاعتماد', title: 'اعتماد المدرب نهائي', description: 'التصحيح اللاحق لا يستبدل السجل المعتمد.' },
    ],
  },
  {
    path: '/trainer/assessments',
    role: 'trainer',
    navLabel: 'التقييمات',
    title: 'التقييمات',
    description: 'التقييمات وفق مكونات الأكاديمية وسجل المحاولات.',
    notice: 'مكونات التقييم تُحمّل من الإدارة بعد اعتمادها؛ لا توجد درجات أو بيانات طالب حقيقية هنا.',
    cards: [
      { eyebrow: 'النهائي', title: 'عتبة الاجتياز 75%', description: 'النتيجة النهائية المعتمدة لا يعدلها مستخدم آخر.' },
      { eyebrow: 'الانقطاع', title: 'شهر أو أكثر يتطلب قرار عودة', description: 'يشمل ذلك اختبار ما سبق دراسته قبل تحديد المسار.' },
    ],
  },
  {
    path: '/trainer/tasks',
    role: 'trainer',
    navLabel: 'المهام',
    title: 'المهام والواجبات',
    description: 'مهام الطلاب ومشاريعهم ضمن المجموعة المسندة.',
    notice: 'إرسال المواد والفيديوهات يتم عبر قناة WhatsApp الاحتياطية المعتمدة؛ لا رفع ملفات في هذه المعاينة.',
    cards: [{ eyebrow: 'المواد', title: 'لا يوجد رفع للموقع', description: 'إدارة مواد المجموعة واحتفاظها تحتاج قرارًا إضافيًا.' }],
  },
  {
    path: '/trainer/notifications',
    role: 'trainer',
    navLabel: 'الإشعارات',
    title: 'إشعارات المدرب',
    description: 'تنبيهات أعمال الطلاب ومواعيد المجموعات.',
    notice: 'الرسائل غير موصولة ولا تُرسل من هذه المعاينة.',
    cards: [{ eyebrow: 'الخصوصية', title: 'بدون بيانات شخصية', description: 'لا تعرض الواجهة بيانات طلاب أو تفاصيل مالية.' }],
  },
  {
    path: '/trainer/profile',
    role: 'trainer',
    navLabel: 'الملف الشخصي',
    title: 'ملف المدرب',
    description: 'بيانات وصورة المدرب وفق الحقول التي يعتمدها المنتج.',
    notice: 'الحقول التي يختارها المدرب وما يظهر للآخرين ما زالت بحاجة اعتماد.',
    cards: [{ eyebrow: 'الملف', title: 'غير موصول', description: 'لا تحفظ المعاينة صورة أو معلومات شخصية.' }],
  },
  {
    path: '/guardian',
    role: 'guardian',
    navLabel: 'الرئيسية',
    title: 'مساحة ولي الأمر',
    description: 'ملخص محدود لبيانات الطالب المرتبط فقط.',
    notice: 'بيانات اصطناعية للعرض. إنشاء أو تغيير ربط ولي الأمر غير متاح؛ إجراء التحقق ما زال بحاجة اعتماد.',
    cards: [
      { eyebrow: 'النطاق', title: 'طالب واحد مرتبط', description: 'لا يمكن استعراض طالب آخر أو فتح ملفه.' },
      { eyebrow: 'المتابعة', title: 'حالة الدراسة والخطابات', description: 'تُعرض فقط عبر projection محدود موثوق.' },
      { eyebrow: 'الإشعارات', title: 'تنبيهات الطالب المالية', description: 'لا مجموعات أو محاضرات ضمن مساحة ولي الأمر.' },
    ],
  },
  {
    path: '/guardian/student',
    role: 'guardian',
    navLabel: 'ملخص الطالب',
    title: 'ملخص الطالب المرتبط',
    description: 'الاسم والكورسات وحالة الإكمال والإنجازات المسموح بها.',
    notice: 'لا توجد علاقة حساب فعلية أو بيانات طالب في هذه المعاينة.',
    cards: [{ eyebrow: 'عرض محدود', title: 'لا ملف كامل', description: 'لا تُعرض بيانات الاتصال أو الرقم القومي أو الملف الشخصي الكامل.' }],
    columns: ['المعلومة', 'حدود العرض'],
    rows: [
      ['الكورسات وحالة الإكمال', 'ملخص موثوق فقط'],
      ['الإنجازات', 'ضمن الطالب المرتبط فقط'],
      ['المجموعات والمحاضرات', 'غير مسموح'],
    ],
  },
  {
    path: '/guardian/courses',
    role: 'guardian',
    navLabel: 'الكورسات والإنجازات',
    title: 'كورسات وإنجازات الطالب',
    description: 'الكورسات المسجلة والمكتملة والإنجازات المصرح بها.',
    notice: 'لا توجد سجلات فعلية موصولة. إفادة Free Course ليست شهادة أكاديمية ولا تُسجل هنا كشهادة.',
    cards: [{ eyebrow: 'المصدر', title: 'عرض محدود وآمن', description: 'لا تُحمّل كل حقول ملف الطالب.' }],
  },
  {
    path: '/guardian/letters',
    role: 'guardian',
    navLabel: 'خطابات التقييم',
    title: 'خطابات التقييم',
    description: 'نسخ الخطابات الصادرة بعد التقييمات النهائية.',
    notice: 'لا ينشئ العرض خطابًا أو يرسله. كل تقييم نهائي ينتج خطابًا جديدًا وتبقى النسخ السابقة محفوظة.',
    cards: [{ eyebrow: 'سجل الخطابات', title: 'لا يوجد سجل موصول', description: 'التوليد والتسليم ينتظران مراجعة العقد والتكامل.' }],
  },
  {
    path: '/guardian/notifications',
    role: 'guardian',
    navLabel: 'الإشعارات',
    title: 'إشعارات ولي الأمر',
    description: 'الإشعارات المسموح بها عن الطالب المرتبط.',
    notice: 'لا ترسل هذه المعاينة رسائل فعلية ولا تعرض مبالغ أو استحقاقات حقيقية.',
    cards: [{ eyebrow: 'قناة التسليم', title: 'غير موصولة', description: 'حالة التسليم مستقلة عن حالة المجال.' }],
  },
  {
    path: '/supervisor',
    role: 'supervisor',
    navLabel: 'الرئيسية',
    title: 'مساحة المشرف',
    description: 'أعمال المشرف ضمن grants والنطاقات التي يحددها المدير.',
    notice: 'هذه ليست جلسة مشرف موثقة. صفة المشرف وحدها لا تمنح أي وصول، ولا تعمل grants في هذه المعاينة.',
    cards: [
      { eyebrow: 'الطلبات', title: 'مراجعة ضمن الصلاحية', description: 'كل إجراء يتطلب grant ونطاقًا وحالة حساب صحيحة.' },
      { eyebrow: 'المجموعات', title: 'إدارة تشغيلية', description: 'لا تُكشف مجموعة خارج التفويض.' },
      { eyebrow: 'الأرشيف', title: 'وصول مستقل ومحدد', description: 'لا يفتح إلا بصلاحية viewer والنطاق المعتمد.' },
    ],
  },
  {
    path: '/supervisor/admissions',
    role: 'supervisor',
    navLabel: 'القبول',
    title: 'مراجعة طلبات القبول',
    description: 'طلبات التسجيل التي تقع ضمن grant المشرف.',
    notice: 'المراجعة والقبول والرفض ليست مفعلة. يتطلب القرار خدمة موثوقة وسجل تدقيق.',
    cards: [{ eyebrow: 'قيد التنفيذ', title: 'لا قرارات محفوظة', description: 'لا تُمنح صلاحيات طالب نشط قبل موافقة الإدارة.' }],
  },
  {
    path: '/supervisor/groups',
    role: 'supervisor',
    navLabel: 'المجموعات',
    title: 'المجموعات والتسكين',
    description: 'المجموعات والانتظار والتسكين ضمن نطاق الإدارة.',
    notice: 'لا تُنشئ هذه الشاشة مجموعة أو تنقل طالبًا. القرارات التنفيذية لم تُربط بخدمات موثوقة.',
    cards: [
      { eyebrow: 'إنشاء مجموعة', title: 'يتطلب ستة طلاب مسجلين', description: 'يمكن للإدارة السماح بالبدء استثناءً مع توثيق ذلك.' },
      { eyebrow: 'الرمز', title: 'يولّد النظام رمزًا فريدًا', description: 'لا يُدخل رمز المجموعة ولا يُعتمد من هذه المعاينة.' },
    ],
  },
  {
    path: '/supervisor/trainers',
    role: 'supervisor',
    navLabel: 'المدربون',
    title: 'متابعة المدربين',
    description: 'عرض وإدارة ضمن grant ونطاق محددين.',
    notice: 'لا يُفترض أن كل مشرف يرى كل المدربين؛ النطاق مرتبط بالتفويض الممنوح.',
    cards: [{ eyebrow: 'الإسناد', title: 'لا إسنادات فعلية', description: 'لا تعرض المعاينة ملفات مدربين أو معلومات شخصية.' }],
  },
  {
    path: '/supervisor/finance',
    role: 'supervisor',
    navLabel: 'الاشتراكات والاستحقاقات',
    title: 'الاشتراكات والاستحقاقات',
    description: 'مساحة مالية للمخولين فقط؛ لا تظهر للمدرب.',
    notice: 'لا توجد سجلات مالية في المعاينة. يلزم grant مالي ونطاق صالح لكل عملية.',
    cards: [
      { eyebrow: 'الاشتراك', title: 'قيمة يحددها المشرف أو المدير', description: 'لا أسعار افتراضية، والعملات المسموحة EGP وSAR وAED.' },
      { eyebrow: 'الاستحقاق', title: 'إنشاء يدوي بعد الاشتراك', description: 'لا توليد آلي أو cron للاستحقاقات في الإصدار الأول.' },
      { eyebrow: 'الحجب', title: 'رفع الحجب يدويًا', description: 'لا يُرفع الحجب تلقائيًا عند تسجيل السداد.' },
    ],
  },
  {
    path: '/supervisor/permissions',
    role: 'supervisor',
    navLabel: 'صلاحياتي',
    title: 'نطاق وصلاحيات المشرف',
    description: 'معلومات توعوية عن التفويض، وليست grants فعالة.',
    notice: 'قائمة grants التفصيلية ونطاقاتها غير مكتملة. المدير وحده يمنح أو يسحب الصلاحيات؛ لا يوجد self-grant.',
    cards: [{ eyebrow: 'التحقق', title: 'صلاحية + نطاق + حالة حساب', description: 'يجب فرضها في الخادم وقاعدة البيانات، لا بالواجهة فقط.' }],
  },
  {
    path: '/supervisor/operations',
    role: 'supervisor',
    navLabel: 'الأعمال التشغيلية',
    title: 'الأعمال التشغيلية',
    description: 'متابعة أعمال الفريق وسجل التنفيذ وفق التفويض.',
    notice: 'لا تسجل المعاينة ساعات عمل أو أعمالًا إدارية. وسيلة إثبات الوقت وتصحيح السجلات تحتاج اعتمادًا.',
    cards: [{ eyebrow: 'التدقيق', title: 'لا أحداث تشغيلية موصولة', description: 'الإجراءات الحساسة تتطلب audit موثوقًا.' }],
  },
  {
    path: '/supervisor/archive',
    role: 'supervisor',
    navLabel: 'الأرشيف',
    title: 'الأرشيف الإداري',
    description: 'واجهة تعريفية للوصول المقيد إلى السجلات المؤرشفة.',
    notice: 'لا تعرض المعاينة أرشيفًا. الوصول يتطلب grant viewer مستقلًا وسياسة احتفاظ معتمدة.',
    cards: [{ eyebrow: 'الحماية', title: 'لا حذف أو تعديل', description: 'أعمال الأرشفة والحذف النهائي ليست مفعلة.' }],
  },
  {
    path: '/supervisor/reports',
    role: 'supervisor',
    navLabel: 'التقارير',
    title: 'تقارير المشرف',
    description: 'تقارير ضمن التفويض والنطاق المعتمد فقط.',
    notice: 'لا توجد تقارير حية أو تصدير. لا تعرض أي بيانات شخصية أو مالية في المعاينة.',
    cards: [{ eyebrow: 'مصدر البيانات', title: 'غير موصول', description: 'لا تستند الأرقام إلى قاعدة بيانات.' }],
  },
  {
    path: '/supervisor/notifications',
    role: 'supervisor',
    navLabel: 'الإشعارات',
    title: 'إشعارات المشرف',
    description: 'حالة صندوق الإشعارات ضمن الوظائف المصرح بها.',
    notice: 'لا يرسل العرض رسائل ولا يتصل بمزود خارجي.',
    cards: [{ eyebrow: 'Outbox', title: 'غير موصول', description: 'يجب فصل فشل التسليم عن حالة التسجيل أو الدفع.' }],
  },
];

const roleDetails: Record<WorkspaceRole, { title: string; basePath: string }> = {
  student: { title: 'مساحة الطالب', basePath: '/student' },
  trainer: { title: 'مساحة المدرب', basePath: '/trainer' },
  guardian: { title: 'مساحة ولي الأمر', basePath: '/guardian' },
  supervisor: { title: 'مساحة المشرف', basePath: '/supervisor' },
};

function DemoTable({
  columns,
  rows,
  loading = false,
  error = null,
}: {
  columns: string[];
  rows: string[][];
  loading?: boolean;
  error?: string | null;
}) {
  const { t, locale } = useLocale();

  return (
    <div className="role-table-card">
      <div className="role-table-scroll" role="region" aria-label={t('سجلات توضيحية')} tabIndex={0}>
        <table className="role-table">
          <caption>{t('بيانات توضيحية فقط')}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th scope="col" key={column}>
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
                      <div className="table-skeleton-bar" style={{ width: `${65 + ((idx + cIdx) % 3) * 15}%` }} />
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
            ) : rows.length > 0 ? (
              rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, index) => (
                    <td key={`${row[0]}-${index}`}>{t(cell)}</td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td className="table-empty-cell" colSpan={columns.length}>
                  <span className="table-empty-icon" aria-hidden="true">📭</span>
                  <p className="table-empty-title">{locale === 'ar' ? 'لا توجد سجلات حالياً' : 'No records currently'}</p>
                  <p className="table-empty-desc">{locale === 'ar' ? 'لم يتم العثور على أية بيانات في هذا القسم.' : 'No data found in this section.'}</p>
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
  const page = pages.find((item) => item.path === appPath);

  useEffect(() => {
    document.title = page ? `${t(page.title)} | TKA Egypt` : `${t('الصفحة غير موجودة')} | TKA Egypt`;
  }, [page, t]);

  if (!page) {
    const unknownRole = roleDetails[appPath.split('/')[1] as WorkspaceRole];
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

  const role = roleDetails[page.role];
  const rolePages = pages.filter((item) => item.role === page.role);

  const { user } = useAuth();
  const [liveEnrollments, setLiveEnrollments] = useState<any[] | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveAttendance, setLiveAttendance] = useState<any[] | null>(null);
  const [liveAttendanceError, setLiveAttendanceError] = useState<string | null>(null);
  const [liveGrants, setLiveGrants] = useState<any[] | null>(null);
  const [liveGrantsError, setLiveGrantsError] = useState<string | null>(null);
  const [liveGuardian, setLiveGuardian] = useState<any | null>(null);
  const [liveGuardianError, setLiveGuardianError] = useState<string | null>(null);
  const [liveSummary, setLiveSummary] = useState<Record<string, number> | null>(null);
  const [liveSummaryError, setLiveSummaryError] = useState<string | null>(null);

  useEffect(() => {
    if (page.path !== '/student/courses' || !user || !supabase) return;
    let cancelled = false;
    supabase
      .from('enrollments')
      .select('id, status, course:courses(id, title, published)')
      .eq('student_id', user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLiveError(error.message);
        else setLiveEnrollments(data ?? []);
      });
    return () => { cancelled = true; };
  }, [page.path, user]);

  useEffect(() => {
    if (page.path !== '/trainer/attendance' || !user || !supabase) return;
    let cancelled = false;
    supabase
      .from('attendance_records')
      .select('id, status, lesson:lessons(id, title), approved_at')
      .eq('recorded_by', user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLiveAttendanceError(error.message);
        else setLiveAttendance(data ?? []);
      });
    return () => { cancelled = true; };
  }, [page.path, user]);

  useEffect(() => {
    if (page.path !== '/supervisor/finance' || !user || !supabase) return;
    let cancelled = false;
    supabase
      .from('supervisor_grants')
      .select('id, permission_key, scope_type, scope_id, revoked_at')
      .eq('supervisor_id', user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLiveGrantsError(error.message);
        else setLiveGrants(data ?? []);
      });
    return () => { cancelled = true; };
  }, [page.path, user]);

  useEffect(() => {
    if (page.path !== '/guardian/student' || !user || !supabase) return;
    let cancelled = false;
    supabase
      .from('guardian_links')
      .select('student_id, student:profiles(id, display_name, preferred_locale)')
      .eq('guardian_id', user.id)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLiveGuardianError(error.message);
        else setLiveGuardian((data && data[0]) ?? null);
      });
    return () => { cancelled = true; };
  }, [page.path, user]);

  useEffect(() => {
    if (!user || !supabase || page.path === '/student/courses' || page.path === '/trainer/attendance' || page.path === '/supervisor/finance' || page.path === '/guardian/student') return;
    let cancelled = false;
    const table = page.role === 'student' ? 'enrollments' : page.role === 'trainer' ? 'trainer_assignments' : page.role === 'guardian' ? 'guardian_links' : 'supervisor_grants';
    const col = page.role === 'student' ? 'student_id' : page.role === 'trainer' ? 'trainer_id' : page.role === 'guardian' ? 'guardian_id' : 'supervisor_id';
    supabase.from(table).select('id', { count: 'exact', head: true }).eq(col, user.id).then(({ count, error }) => {
      if (cancelled) return;
      if (error) setLiveSummaryError(error.message);
      else setLiveSummary({ count: count ?? 0 });
    });
    return () => { cancelled = true; };
  }, [page.path, user, page.role]);

  return (
    <div className="role-workspace" dir={dir} lang={locale}>
      <section className="page-banner role-banner">
        <div className="wrap">
          <p className="eyebrow"><span /> {t(role.title)}</p>
          <h1>{t(page.title)}</h1>
          <p>{t(page.description)}</p>
        </div>
      </section>

      <div className="wrap role-content">
        <div className="role-demo-notice" role="note">
          <strong>{t('معاينة توثيقية فقط')}</strong>
          <span>{t(page.notice)}</span>
        </div>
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
          <Link to={href(role.basePath)} className="role-return-link">{t('الرئيسية')}</Link>
        </nav>
      </div>

      <section className="section role-section">
        <div className="wrap">
          <div className="section-heading role-section-heading">
            <div>
              <p className="eyebrow eyebrow-blue"><span /> {t('مساحة العمل')}</p>
              <h2>{t(page.title)}</h2>
            </div>
          </div>
          <StatusPanel kind="empty" message={t('الخدمات والبيانات غير موصولة؛ لن تُحفظ أي تغييرات من هذه الصفحة.')} />
          <div className="role-cards">
            {page.cards.map((card) => (
              <article className="program-card role-card" key={card.title}>
                <p className="eyebrow eyebrow-blue">{t(card.eyebrow)}</p>
                <h3>{t(card.title)}</h3>
                <p>{t(card.description)}</p>
              </article>
            ))}
          </div>
          {page.columns && page.rows && <DemoTable columns={page.columns} rows={page.rows} />}
          <div className="role-table-card" style={{ marginTop: 18 }}>
            <h3>{t('بيانات حية (Supabase)')}</h3>
            {!user && <p>{t('سجّل الدخول لعرض البيانات.')}</p>}
            {user && liveSummaryError && <p role="alert">{liveSummaryError}</p>}
            {user && liveSummary && <p>{t('السجلات')}: {liveSummary.count}</p>}
          </div>
          {page.path === '/student/courses' && (
            <div className="role-table-card" style={{ marginTop: 18 }}>
              <h3>{t('بيانات حية (Supabase)')}</h3>
              {!user && <p>{t('سجّل الدخول لعرض تسجيلاتك.')}</p>}
              {user && liveError && <p role="alert">{liveError}</p>}
              {user && liveEnrollments && liveEnrollments.length === 0 && <p>{t('لا توجد تسجيلات (seed data: auth.users minimal — أنشئ مستخدمًا عبر Supabase Auth).')}</p>}
              {user && liveEnrollments && liveEnrollments.length > 0 && (
                <ul>{liveEnrollments.map((e: any) => <li key={e.id}>{e.course?.title ?? e.id} — {e.status}</li>)}</ul>
              )}
            </div>
          )}
          {page.path === '/trainer/attendance' && (
            <div className="role-table-card" style={{ marginTop: 18 }}>
              <h3>{t('بيانات حية (Supabase)')}</h3>
              {!user && <p>{t('سجّل الدخول لعرض سجلات الحضور.')}</p>}
              {user && liveAttendanceError && <p role="alert">{liveAttendanceError}</p>}
              {user && liveAttendance && liveAttendance.length === 0 && <p>{t('لا توجد سجلات حضور.')}</p>}
              {user && liveAttendance && liveAttendance.length > 0 && (
                <ul>{liveAttendance.map((a: any) => <li key={a.id}>{a.lesson?.title ?? a.id} — {a.status}</li>)}</ul>
              )}
            </div>
          )}
          {page.path === '/supervisor/finance' && (
            <div className="role-table-card" style={{ marginTop: 18 }}>
              <h3>{t('بيانات حية (Supabase)')}</h3>
              {!user && <p>{t('سجّل الدخول لعرض grants.')}</p>}
              {user && liveGrantsError && <p role="alert">{liveGrantsError}</p>}
              {user && liveGrants && liveGrants.length === 0 && <p>{t('لا توجد grants مسندة.')}</p>}
              {user && liveGrants && liveGrants.length > 0 && (
                <ul>{liveGrants.map((g: any) => <li key={g.id}>{g.permission_key} — {g.scope_type}</li>)}</ul>
              )}
            </div>
          )}
          {page.path === '/guardian/student' && (
            <div className="role-table-card" style={{ marginTop: 18 }}>
              <h3>{t('بيانات حية (Supabase)')}</h3>
              {!user && <p>{t('سجّل الدخول لعرض الطالب المرتبط.')}</p>}
              {user && liveGuardianError && <p role="alert">{liveGuardianError}</p>}
              {user && liveGuardian && (
                <ul>
                  <li>{t('الطالب')}: {liveGuardian.student?.display_name ?? liveGuardian.student_id}</li>
                </ul>
              )}
              {user && !liveGuardianError && !liveGuardian && <p>{t('لا يوجد طالب مرتبط (seed data minimal).')}</p>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
