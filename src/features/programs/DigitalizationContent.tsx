import { Link } from 'react-router-dom';
import '../../styles/digitalization.css';

/**
 * Digitalization & AI program page.
 *
 * Every line of copy is the owner's own text (Nov 17, 2026): the introduction,
 * the actions, the figures, the six differentiators, the audience, the three
 * levels with their syllabus and graduation projects, the journey, the
 * certificates, the enrolment rules, the frequently asked questions and the
 * closing call to action. The English column is a faithful translation of the
 * same sentences, not additional marketing copy.
 *
 * Two actions need a channel that the repository cannot provide on its own:
 *  - "book a placement test" and "talk to the programme team" use the site's
 *    existing WhatsApp channel (VITE_WHATSAPP_PHONE), exactly like the login
 *    page does;
 *  - "download the PDF" prints the page itself (no separate PDF asset is
 *    published), so the visitor can save it as a PDF.
 */

interface DzLevel {
  label: { ar: string; en: string };
  title: { ar: string; en: string };
  card: { ar: string; en: string };
  duration: { ar: string; en: string };
  audience: { ar: string; en: string };
  learn: string[];
  project: { ar: string; en: string };
  projectBody: { ar: string; en: string };
  outcome: { ar: string; en: string };
}

const LEVELS: DzLevel[] = [
  {
    label: { ar: 'المستوى الأول — المبتدئ', en: 'Level One — Beginner' },
    title: {
      ar: 'الأساس الرقمي والذكاء الاصطناعي في حياتك وعملك',
      en: 'The digital foundation and AI in your life and work',
    },
    card: {
      ar: 'الأساس الرقمي وICDL + الذكاء الاصطناعي في حياتك وعملك — 3 أشهر / 36 ساعة — مشروع: رقمنة عملية بسيطة بمساعد ذكي موثّق.',
      en: 'The digital foundation and ICDL plus AI in your life and work — 3 months / 36 hours — project: digitising a simple process with a documented AI assistant.',
    },
    duration: { ar: '3 أشهر — 36 ساعة (3 ساعات أسبوعيًا)', en: '3 months — 36 hours (3 hours a week)' },
    audience: {
      ar: 'من ليست لديه معرفة منظمة بالحاسب والأدوات المكتبية والذكاء الاصطناعي.',
      en: 'For anyone without structured knowledge of the computer, office tools and AI.',
    },
    learn: [
      'أساسيات الحاسب وإدارة الملفات والحسابات والإنترنت بأمان (محتوى ICDL).',
      'معالج النصوص: مستندات وتقارير وسيرة ذاتية بمواصفات مهنية.',
      'الجداول الإلكترونية: صيغ، تنسيق شرطي، رسوم بيانية، جداول محورية تمهيدية.',
      'العروض التقديمية: بناء السرد والتصميم والإلقاء.',
      'التعاون السحابي: البريد المهني، الاجتماعات، المشاركة والصلاحيات، إدارة المهام.',
      'أمن المعلومات الشخصي: كلمات المرور، المصادقة الثنائية، التصيّد، حماية البيانات.',
      'أساسيات التحول الرقمي: الفرق بين الرقمنة والتحول، الخدمات الرقمية، البيانات كأصل، رسم العمليات البسيطة، وتحديد نقاط الألم.',
      'الذكاء الاصطناعي في الحياة اليومية والعملية: كيف يعمل ولماذا يُخطئ، هندسة الأوامر (Prompt Engineering)، التلخيص والبحث والتفريغ والترجمة وتوليد العروض، والتأهيل لسوق العمل.',
      'الاستخدام المسؤول: الهلوسة والتحقق، التحيّز، الخصوصية، الأمانة المهنية.',
    ],
    project: {
      ar: 'رقمنة عملية بسيطة + مساعد ذكي موثّق',
      en: 'Digitising a simple process + a documented AI assistant',
    },
    projectBody: {
      ar: 'تختار عملية يدوية حقيقية (تسجيل طلبات، متابعة مصروفات، حضور، مخزون…) وتحوّلها إلى منظومة رقمية: خريطة للعملية، نموذج جمع بيانات، جدول ذكي بلوحة ملخص، إجراء تشغيل موحّد، تقرير وعرض تقديمي، ومجموعة أوامر ذكاء اصطناعي موثّقة مع إثبات الوقت الموفّر.',
      en: 'You choose a real manual process (request handling, expense tracking, attendance, stock…) and turn it into a digital system: a process map, a data-collection form, a smart sheet with a summary dashboard, a standard operating procedure, a report and a presentation, plus a documented set of AI prompts with evidence of the time saved.',
    },
    outcome: {
      ar: 'بعد هذا المستوى تكون قادرًا على: إدارة عملك الرقمي بأمان، إنتاج مستندات وجداول وعروض احترافية، وشرح التحول الرقمي واستخدام الذكاء الاصطناعي بوعي في مهامك اليومية.',
      en: 'After this level you are able to: run your digital work securely, produce professional documents, spreadsheets and presentations, and explain digital transformation and conscious AI use in your daily tasks.',
    },
  },
  {
    label: { ar: 'المستوى الثاني — المتوسط', en: 'Level Two — Intermediate' },
    title: {
      ar: 'التحول الرقمي المتقدم: العمليات والبيانات والأتمتة',
      en: 'Advanced digital transformation: processes, data and automation',
    },
    card: {
      ar: 'العمليات والبيانات والأتمتة بدون كود — 3 أشهر / 36 ساعة — مشروع: أتمتة عملية حقيقية بأثر مقيس.',
      en: 'Processes, data and no-code automation — 3 months / 36 hours — project: automating a real process with measured impact.',
    },
    duration: { ar: '3 أشهر — 36 ساعة (3 ساعات أسبوعيًا)', en: '3 months — 36 hours (3 hours a week)' },
    audience: {
      ar: 'من يتقن ICDL وأساسيات الذكاء الاصطناعي وهندسة الأوامر.',
      en: 'For anyone proficient in ICDL, AI basics and prompt engineering.',
    },
    learn: [
      'تحليل وتصميم العمليات: رسم As‑Is / To‑Be، تحديد الفاقد والانتظار، تحليل السبب الجذري، ومؤشرات الأداء.',
      'ترتيب فرص الأتمتة بالأثر والجهد، وقاعدة "بسّط قبل أن تُؤتمت".',
      'البيانات والتحليلات: Excel متقدم وPower Query، أساسيات SQL، تنظيف ودمج البيانات، وبناء لوحات مؤشرات تفاعلية (Power BI) تحكي قصة قرار.',
      'الأتمتة بدون كود: بناء سيناريوهات كاملة (نموذج ← تحقق ← موافقة ← إشعار ← تحديث ← أرشفة) بمعالجة للأخطاء، ومقدمة إلى RPA.',
      'الذكاء الاصطناعي التطبيقي المتقدم: مساعد يعمل على مستندات جهة حقيقية (RAG) مع استشهادات، استخراج البيانات من الفواتير والنماذج (OCR)، سلاسل الأوامر، وتقييم جودة المخرجات.',
      'قيادة التحول: تقييم النضج الرقمي، خارطة طريق، حساب العائد وفترة الاسترداد، إدارة التغيير، والعمل الرشيق (Agile).',
      'الحوكمة: الأمن والخصوصية، سياسة الاستخدام المسؤول، وسجل المخاطر.',
    ],
    project: {
      ar: 'أتمتة عملية حقيقية من الطرف إلى الطرف مع قياس أثر',
      en: 'End-to-end automation of a real process with measured impact',
    },
    projectBody: {
      ar: 'تعمل فريقًا لصالح جهة حقيقية: تحليل العملية وقياس وضعها الحالي، بناء الأتمتة ولوحة المؤشرات والمساعد المعرفي، ثم إثبات النتائج بالأرقام (زمن أقل، أخطاء أقل، ساعات موفّرة شهريًا) مع خطة تبنّي ودليل تشغيل.',
      en: 'You work in a team for a real organisation: analyse the process and measure its current state, build the automation, the dashboard and the knowledge assistant, then prove the results in numbers (less time, fewer errors, hours saved monthly) with an adoption plan and an operating guide.',
    },
    outcome: {
      ar: 'بعد هذا المستوى تكون قادرًا على: إعادة تصميم عملية مؤسسية، وبناء حل أتمتة وبيانات يعمل فعليًا، وقياس أثره والدفاع عنه أمام الإدارة.',
      en: 'After this level you are able to: redesign an institutional process, build an automation and data solution that really works, measure its impact and defend it to management.',
    },
  },
  {
    label: { ar: 'المستوى الثالث — الخبير', en: 'Level Three — Expert' },
    title: {
      ar: 'التحول الرقمي لريادة الأعمال ووكلاء الذكاء الاصطناعي في الإدارة والحسابات',
      en: 'Digital transformation for entrepreneurship and AI agents in administration and accounting',
    },
    card: {
      ar: 'ريادة الأعمال الرقمية ووكلاء الذكاء الاصطناعي في الإدارة والحسابات — 3 أشهر / 36 ساعة — مشروع: ظهر مكتبي ذاتي التشغيل.',
      en: 'Digital entrepreneurship and AI agents in administration and accounting — 3 months / 36 hours — project: a self-running desk.',
    },
    duration: { ar: '3 أشهر — 36 ساعة (3 ساعات أسبوعيًا)', en: '3 months — 36 hours (3 hours a week)' },
    audience: {
      ar: 'من أتمّ المستوى الثاني أو يملك خبرة مكافئة في الأتمتة والبيانات.',
      en: 'For anyone who finished level two or holds equivalent automation and data experience.',
    },
    learn: [
      'التحول الرقمي كنموذج عمل: مخطط نموذج العمل، عرض القيمة الرقمي، نماذج الإيراد، اقتصاديات الوحدة والتسعير، أقل منتج قابل للتطبيق، وخطة الدخول للسوق.',
      'المعمارية والتكامل: كيف تتحدث الأنظمة مع بعضها (APIs / Webhooks)، قواعد البيانات، التطبيقات منخفضة الكود، السحابة، الأمن بالتصميم، والتكلفة الكلية للملكية.',
      'هندسة الوكلاء الذكيين (AI Agents): تشريح الوكيل (نموذج + أدوات + ذاكرة + معرفة + تخطيط)، بناء وكيل يعمل فعليًا، تنسيق عدة وكلاء معًا، الضوابط الواقية، المراجعة البشرية، الاختبار والمراقبة وإدارة التكلفة.',
      'الوكلاء في العمل الإداري: فرز الطلبات والسير الذاتية، التهيئة والإجازات، المشتريات وأوامر الشراء، مراجعة العقود واستخراج المخاطر، خدمة العملاء والتصعيد، محاضر الاجتماعات ومتابعة المهام، والتقارير الدورية.',
      'الوكلاء في الحسابات والمالية: استخراج الفواتير والتحقق منها، المطابقة الثلاثية، الترميز المحاسبي المقترح، كشف التكرار والشذوذ، التسوية البنكية، متابعة التحصيل وأعمار الديون، التنبؤ بالتدفق النقدي، ومساعدة الإقفال الشهري — مع ضوابط داخلية ومسار تدقيق كامل وموافقة بشرية إلزامية قبل أي ترحيل أو صرف.',
      'الحوكمة والامتثال: مبادئ إدارة مخاطر الذكاء الاصطناعي، حماية البيانات، وسجل حالات الاستخدام والوكلاء.',
    ],
    project: {
      ar: 'مشروع رقمي بظهر مكتبي ذاتي التشغيل',
      en: 'A digital project with a self-running desk',
    },
    projectBody: {
      ar: 'تبني مشروعًا رقميًا أو حلًا تحويليًا لجهة قائمة، قلبه نظام وكلاء يعمل في الإدارة والحسابات، مع نموذج عمل وأرقام، ومعمارية موثّقة، ونتائج اختبار، ولوحة مؤشرات، ووثيقة حوكمة ومخاطر، وعرض حي أمام لجنة تحكيم.',
      en: 'You build a digital project or a transformation solution for an existing organisation, turn it into an agent system running in administration and accounting, with a business model and numbers, documented architecture, test results, a dashboard, a governance and risk document, and a live presentation before a judging panel.',
    },
    outcome: {
      ar: 'بعد هذا المستوى تكون قادرًا على: تصميم حل رقمي قابل للبيع أو التطبيق، وبناء نظام وكلاء مضبوط يمكن تسليمه لعميل، وأتمتة دورة إدارية ومالية بمسؤولية مهنية كاملة.',
      en: 'After this level you are able to: design a digital solution that can be sold or applied, build a controlled agent system that can be handed to a client, and automate an administrative and financial cycle with full professional responsibility.',
    },
  },
];

const FEATURES = [
  {
    title: 'تدرّج حقيقي بلا فجوات',
    body: 'كل مستوى يبني على السابق، فلا تضيع في مصطلحات لم تُشرح، ولا تُعاد عليك basics تعرفها.',
  },
  {
    title: '70% من الوقت تطبيق',
    body: 'نشرح بإيجاز، وننفّذ كثيرًا. تخرج بأعمال، لا بملاحظات.',
  },
  {
    title: 'مشروع تخرّج لكل مستوى',
    body: 'مشروعات على عمليات وجهة حقيقية، بأثر مقيس بالوقت والتكلفة.',
  },
  {
    title: 'أحدث الممارسات',
    body: 'تعلّم مقلوب، تعلّم بالأقران، إرشاد ومتابعة فردية، ومساعد تعلّم ذكي خاص بالبرنامج.',
  },
  {
    title: 'الذكاء الاصطناعي بمسؤولية',
    body: 'تتعلّم التحقق من المخرجات، وحماية البيانات، والمراجعة البشرية — وهي المهارة التي تفرّق بين المستخدم المحترف والمستخدم العشوائي.',
  },
  {
    title: 'ملف أعمال + شارات رقمية',
    body: 'ما تتعلّمه يصبح دليلًا مرئيًا يمكنك عرضه على أصحاب العمل.',
  },
];

const AUDIENCE = [
  'الخريجون الجدد وحديثو التخرج من أي تخصص، الراغبون في مهارة مطلوبة في كل قطاع.',
  'من يعمل في الإدارة أو الحسابات أو خدمة العملاء أو الموارد البشرية، ويريد أتمتة عمله.',
  'من لديه أساسيات الحاسب ويريد الانتقال إلى تحليل البيانات والأتمتة والذكاء الاصطناعي التطبيقي.',
  'أصحاب المشروعات الصغيرة والراغبون في ريادة الأعمال الرقمية.',
  'لا يُشترط خلفية برمجية أو تخصص تقني.',
];

const JOURNEY = [
  '12 أسبوعًا لكل مستوى، بواقع 3 ساعات أسبوعيًا (جلسة واحدة أو جلستان حسب الدفعة).',
  'مواد قصيرة قبل كل جلسة، والجلسة نفسها للتطبيق وحل المشكلات.',
  'معمل عملية على أدوات حقيقية بحسابات تدريبية وبيانات آمنة.',
  'مشروع متدرّج يُسلّم على مراحل، مع مرشد ومتابعة وتغذية راجعة.',
  'يوم عرض (Demo Day) في نهاية كل مستوى أمام مقيّمين من سوق العمل.',
  'مجموعات تعلّم صغيرة ومراجعة أقران، لأن التعلّم الجماعي أثبت وأسرع.',
];

const CERTIFICATES = [
  'شهادة إتمام لكل مستوى، وشهادة إتمام للمسار الكامل.',
  'شارات رقمية لكل كفاية رئيسية يمكن إضافتها إلى LinkedIn وسيرتك الذاتية.',
  'ملف أعمال تراكمي يضم ثلاثة مشروعات مكتملة بوثائقها ونتائجها.',
  'تأهيل لمحتوى وحدات ICDL (الامتحان الدولي اختياري في مركز معتمد مستقل).',
];

const ENROLMENT = [
  'التسجيل ثم اختبار تحديد مستوى قصير (مهارات حاسب + أساسيات رقمية).',
  'تُوجَّه إلى المستوى المناسب: الأول، أو الثاني مباشرةً إذا أثبتّ إتقان الأساسيات.',
  'مسار جسري قصير متاح لمن يحتاج تقوية أساسية قبل البدء.',
  'الانتقال للمستوى التالي يتطلب: حضور 80% على الأقل، ودرجة إجمالية 70%، ومشروع تخرّج مقبول.',
];

const FAQ = [
  {
    q: 'هل أحتاج خلفية تقنية أو برمجية؟',
    a: 'لا. البرنامج مصمّم لخريجي كل التخصصات، ويبدأ من الأساس.',
  },
  {
    q: 'هل يجب أن أبدأ من المستوى الأول؟',
    a: 'ليس بالضرورة. اختبار تحديد المستوى يحدّد نقطة انطلاقك، ويمكن الإعفاء من الأساسيات إذا أثبتّ إتقانها.',
  },
  {
    q: 'هل يمكن أخذ مستوى واحد فقط؟',
    a: 'نعم، كل مستوى مستقل بشهادته ومشروعه، شرط استيفاء متطلباته السابقة.',
  },
  {
    q: 'هل أحتاج جهازًا أو اشتراكات مدفوعة؟',
    a: 'تحتاج جهازًا واتصال إنترنت. نعمل بخطط مجانية أو تعليمية وبدائل مفتوحة، ونوفّر بيئة تدريبية آمنة للتطبيق.',
  },
  {
    q: 'هل الحضور أونلاين أم في المعمل؟',
    a: 'يُتاح النمطان حسب الدفعة، والتطبيق العملي مطلوب في الحالتين.',
  },
  {
    q: 'هل يضمن البرنامج وظيفة؟',
    a: 'لا نَعِد بوظيفة، لكننا نبني ما يجعلك مؤهلًا فعلًا: مهارة مطبّقة، ومشروعات موثّقة، وملف أعمال تعرضه على أصحاب العمل، وشبكة خريجين وجهات شريكة.',
  },
  {
    q: 'هل تتغيّر الأدوات المذكورة؟',
    a: 'الأدوات أمثلة تطبيقية قابلة للتحديث؛ نركّز على المبادئ الثابتة وراء كل أداة، ونراجع المنهج دوريًا لمواكبة التطور.',
  },
];

const STATS = [
  { value: '3', ar: 'مستويات', en: 'levels' },
  { value: '108', ar: 'ساعة تدريبية', en: 'training hours' },
  { value: '9', ar: 'أشهر', en: 'months' },
  { value: '36', ar: 'ساعة لكل مستوى', en: 'hours per level' },
  { value: '3', ar: 'مشروعات تخرّج', en: 'graduation projects' },
];

export function DigitalizationContent({
  locale,
  href,
}: {
  locale: 'ar' | 'en';
  href: (to: string) => string;
}) {
  const isAr = locale === 'ar';
  const phone = ((import.meta.env.VITE_WHATSAPP_PHONE as string | undefined) || '').replace(/\D/g, '');
  const contactUrl = (message: string) =>
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  const placementMessage = isAr
    ? 'أرغب في حجز اختبار تحديد المستوى — برنامج التحول الرقمي والذكاء الاصطناعي'
    : 'I would like to book a placement test — Digitalization and AI programme';
  const teamMessage = isAr
    ? 'أرغب في التواصل مع فريق برنامج التحول الرقمي والذكاء الاصطناعي'
    : 'I would like to contact the Digitalization and AI programme team';

  return (
    <>
      {/* Actions */}
      <section className="section wrap dz-actions">
        <div className="dz-actions-inner">
          <Link className="button button-blue" to={href('/admissions?program=digitalization')}>
            {isAr ? 'سجّل الآن' : 'Register now'}
          </Link>
          <a
            className="button button-light"
            href={contactUrl(placementMessage)}
            target="_blank"
            rel="noreferrer"
          >
            {isAr ? 'احجز اختبار تحديد المستوى' : 'Book a placement test'}
          </a>
          <button
            type="button"
            className="dz-alt-action dz-alt-action-light"
            onClick={() => window.print()}
          >
            {isAr ? 'حمّل تفاصيل البرنامج (PDF)' : 'Download the programme details (PDF)'}
          </button>
        </div>
      </section>

      {/* Figures */}
      <section className="section wrap">
        <div className="dz-stats">
          {STATS.map((stat) => (
            <div className="dz-stat" key={stat.ar}>
              <span className="dz-stat-value">{stat.value}</span>
              <span className="dz-stat-label">{locale === 'ar' ? stat.ar : stat.en}</span>
            </div>
          ))}
        </div>
      </section>

      {/* About the programme */}
      <section className="section wrap program-detail">
        <div>
          <p className="eyebrow eyebrow-blue">
            <span /> {isAr ? 'عن البرنامج' : 'ABOUT THE PROGRAMME'}
          </p>
          <h2>{isAr ? 'عن البرنامج' : 'About the programme'}</h2>
          <p className="intro-copy">
            {isAr
              ? 'التحول الرقمي لم يبقَ خيارًا في سوق العمل؛ صار لغة العمل نفسها. والشركات اليوم لا تبحث عن شخص "يعرف يستخدم الكمبيوتر"، بل عن شخص يفهم كيف تُبسَّط الإجراءات، وتُدار البيانات، وتُؤتمت المهام المتكررة بالذكاء الاصطناعي — مع مسؤولية ودقّة.'
              : 'Digital transformation is no longer an option in the job market; it has become the language of work itself. Companies today are not looking for someone who "knows how to use a computer", but for someone who understands how procedures are simplified, how data is managed, and how repetitive tasks are automated with AI — with responsibility and accuracy.'}
          </p>
          <p className="intro-copy">
            {isAr
              ? 'صُمّم هذا البرنامج للخريجين من جميع التخصصات، ليمنحك في تسعة أشهر ما لا تمنحه الدورات المتفرقة: مسارًا متدرّجًا، وتطبيقًا عمليًا في كل جلسة، ومشروعًا حقيقيًا في كل مستوى، وملف أعمال يثبت مهارتك أمام أي جهة توظيف.'
              : 'This programme is designed for graduates of every discipline, and gives you in nine months what separate courses cannot: a progressive path, practical application in every session, a real project in every level, and a portfolio that proves your skill to any employer.'}
          </p>
        </div>
      </section>

      {/* What makes it different */}
      <section className="section wrap">
        <div className="dz-block-head">
          <h2>{isAr ? 'ما يميّز هذا البرنامج' : 'What makes this programme different'}</h2>
        </div>
        <div className="dz-features">
          {FEATURES.map((feature, index) => (
            <article className="dz-feature" key={feature.title}>
              <span className="dz-feature-index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Audience */}
      <section className="section wrap">
        <div className="dz-block-head">
          <h2>{isAr ? 'لمن هذا البرنامج؟' : 'Who is this programme for?'}</h2>
        </div>
        <ul className="dz-list">
          {AUDIENCE.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* The three levels */}
      <section className="section program-section">
        <div className="wrap section-heading">
          <div>
            <p className="eyebrow eyebrow-blue">
              <span /> {isAr ? 'مسار البرنامج' : 'THE PROGRAMME PATH'}
            </p>
            <h2>{isAr ? 'ثلاثة مستويات، تسعة أشهر' : 'Three levels, nine months'}</h2>
          </div>
        </div>

        <div className="dz-levels wrap">
          {LEVELS.map((level) => (
            <article className="dz-level" key={level.label.en}>
              <header className="dz-level-head">
                <p className="eyebrow eyebrow-blue">
                  <span /> {locale === 'ar' ? level.label.ar : level.label.en}
                </p>
                <h3>{locale === 'ar' ? level.title.ar : level.title.en}</h3>
                <p className="dz-level-duration">
                  {isAr ? 'المدة' : 'Duration'}: {locale === 'ar' ? level.duration.ar : level.duration.en}
                </p>
                <p className="dz-level-card">
                  {locale === 'ar' ? level.card.ar : level.card.en}
                </p>
              </header>

              <div className="dz-level-block">
                <h4>{isAr ? 'لمن' : 'Who it is for'}</h4>
                <p>{locale === 'ar' ? level.audience.ar : level.audience.en}</p>
              </div>

              <div className="dz-level-block">
                <h4>{isAr ? 'ماذا تتعلّم' : 'What you learn'}</h4>
                <ul>
                  {level.learn.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="dz-level-block dz-project">
                <h4>{isAr ? 'مشروع التخرّج' : 'Graduation project'}</h4>
                <p className="dz-project-title">
                  {locale === 'ar' ? level.project.ar : level.project.en}
                </p>
                <p>{locale === 'ar' ? level.projectBody.ar : level.projectBody.en}</p>
                <p className="dz-project-outcome">
                  {locale === 'ar' ? level.outcome.ar : level.outcome.en}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* How the journey runs */}
      <section className="section wrap">
        <div className="dz-block-head">
          <h2>{isAr ? 'كيف تسير الرحلة؟' : 'How does the journey run?'}</h2>
        </div>
        <ul className="dz-list">
          {JOURNEY.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* Certificates */}
      <section className="section wrap">
        <div className="dz-block-head">
          <h2>{isAr ? 'الشهادات والمخرجات' : 'Certificates and outputs'}</h2>
        </div>
        <ul className="dz-list">
          {CERTIFICATES.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* Enrolment */}
      <section className="section wrap" id="dz-enrolment">
        <div className="dz-block-head">
          <h2>{isAr ? 'الالتحاق والانتقال بين المستويات' : 'Enrolment and moving between levels'}</h2>
        </div>
        <ul className="dz-list">
          {ENROLMENT.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* Frequently asked questions */}
      <section className="section wrap">
        <div className="dz-block-head">
          <h2>{isAr ? 'الأسئلة الشائعة' : 'Frequently asked questions'}</h2>
        </div>
        <div className="dz-faq">
          {FAQ.map((item) => (
            <details className="dz-faq-item" key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Closing call to action */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <p className="dz-cta-lead">
            {isAr ? 'لا تتعلّم أدوات فقط… تعلّم كيف تُعيد تصميم العمل.' : 'Do not just learn tools… learn how to redesign the work.'}
          </p>
          <h2>{isAr ? 'ابدأ من مستواك الصحيح.' : 'Start from the right level.'}</h2>
          <p>
            {isAr
              ? 'احجز اختبار تحديد المستوى المجاني، واعرف في دقائق أي المستويات يناسبك، وابدأ رحلتك نحو مهارة يطلبها كل قطاع.'
              : 'Book the free placement test, find out in minutes which level fits you, and start towards a skill every sector asks for.'}
          </p>
          <div className="dz-actions-inner dz-cta-actions">
            <Link className="button button-light" to={href('/admissions?program=digitalization')}>
              {isAr ? 'سجّل الآن' : 'Register now'}
            </Link>
            <a
              className="dz-alt-action"
              href={contactUrl(placementMessage)}
              target="_blank"
              rel="noreferrer"
            >
              {isAr ? 'احجز اختبار تحديد المستوى' : 'Book a placement test'}
            </a>
            <a
              className="dz-alt-action"
              href={contactUrl(teamMessage)}
              target="_blank"
              rel="noreferrer"
            >
              {isAr ? 'تحدّث مع فريق البرنامج' : 'Talk to the programme team'}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
