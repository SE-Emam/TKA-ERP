import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import heroTka from '../../web/assets/hero-tka.webp';
import aboutHero from '../../web/assets/about-hero.webp';
import { useLocale } from '../i18n/locale';
import { useAuth } from '../features/auth/AuthProvider';
import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { StatusPanel } from '../components/shared/StatusPanel';

export interface ProgramItem {
  id: string;
  title: { ar: string; en: string };
  summary: { ar: string; en: string };
  mark: string;
}

export const programs: ProgramItem[] = [
  {
    id: 'tech-makers',
    title: { ar: 'صناع التكنولوجيا (Tech Makers)', en: 'Tech Makers' },
    summary: {
      ar: 'استكشف التكنولوجيا من خلال الممارسة العملية وحل المشكلات الإبداعي والمشاريع الواقعية.',
      en: 'Explore technology through guided practice, creative problem-solving, and projects.',
    },
    mark: 'TM',
  },
  {
    id: 'techno-math',
    title: { ar: 'تكنو ماث (Techno Math)', en: 'Techno Math' },
    summary: {
      ar: 'اكتشف المفاهيم الرياضية عبر مسار تعليمي تطبيقي مرتبط بالتقنية والحوسبة.',
      en: 'Discover mathematical ideas through a practical, technology-connected learning path.',
    },
    mark: 'TM',
  },
  {
    id: 'tech-english',
    title: { ar: 'الإنجليزية التقنية (Tech English)', en: 'Tech English' },
    summary: {
      ar: 'ابنِ مهارات التواصل باللغة الإنجليزية في سياق تقني وعملي متقدم.',
      en: 'Build English communication skills through a learning path connected to technology.',
    },
    mark: 'TE',
  },
  {
    id: 'digitalization',
    title: { ar: 'التحول الرقمي (Digitalization)', en: 'Digitalization' },
    summary: {
      ar: 'اكتشف الأدوات الرقمية الحديثة والمهارات التطبيقية لعالم متسارع التغير.',
      en: 'Explore digital tools and practical skills for a changing world.',
    },
    mark: 'DX',
  },
  {
    id: 'free-courses',
    title: { ar: 'الدورات المجانية (Free Courses)', en: 'Free Courses' },
    summary: {
      ar: 'فرص تعليمية مجانية ووصول إلى محتوى الدورات بعد تفعيل التسجيل الأكاديمي.',
      en: 'Explore free learning opportunities and access course content after registration activation.',
    },
    mark: 'FC',
  },
];

interface HeroProps {
  eyebrow?: string;
  title: ReactNode;
  copy?: string;
  image: string;
  action?: { href: string; label: string };
  className?: string;
}

function Hero({ eyebrow, title, copy, image, action, className = '' }: HeroProps) {
  return (
    <section className={`hero ${className}`} style={{ backgroundImage: `url("${image}")` }}>
      <div className="hero-shade" />
      <div className="hero-content wrap">
        {eyebrow && (
          <p className="eyebrow">
            <span />
            {eyebrow}
          </p>
        )}
        <h1>{title}</h1>
        {copy && <p className="hero-copy">{copy}</p>}
        {action && (
          <div className="hero-actions">
            <Link className="button button-light" to={action.href}>
              {action.label}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

export function HomePage() {
  const { locale, href } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'TKA Egypt | تعلّم، أبدع، انمو' : 'TKA Egypt | Learn, Make, Grow';
  }, [locale]);

  return (
    <>
      <Hero
        className="hero-home"
        image={heroTka}
        title={
          locale === 'ar' ? (
            <>
              نجمع التعلم والتقنية
              <br />
              لنبني مهارات عملية.
            </>
          ) : (
            <>
              We combine learning and technology
              <br />
              to build practical skills.
            </>
          )
        }
        action={{
          href: href('/admissions'),
          label: locale === 'ar' ? 'استكشف القبول والتسجيل' : 'Explore admissions',
        }}
      />

      <section className="home-intro section wrap">
        <p className="eyebrow eyebrow-blue">
          <span /> {locale === 'ar' ? 'تعلم يدفعك للأمام' : 'LEARNING THAT MOVES YOU FORWARD'}
        </p>
        <div>
          <h2>
            {locale === 'ar' ? (
              <>
                الأفكار تصبح مهارات
                <br />
                عندما تضعها موضع التنفيذ.
              </>
            ) : (
              <>
                Ideas become skills
                <br />
                when you put them to work.
              </>
            )}
          </h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? 'استكشف مسارات التعلم المصممة للعقول الشغوفة—تجمع بين التقنية والإبداع والتطبيق العملي لبناء مستقبل واعد.'
              : 'Explore learning pathways made for curious minds—combining technology, creativity, and hands-on practice.'}
          </p>
          <Link className="inline-link" to={href('/programs')}>
            {locale === 'ar' ? 'استكشف برامجنا' : 'Explore our programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section className="program-section section">
        <div className="wrap section-heading">
          <div>
            <p className="eyebrow eyebrow-blue">
              <span /> {locale === 'ar' ? 'مسارات التعلم' : 'LEARNING PATHWAYS'}
            </p>
            <h2>{locale === 'ar' ? 'ابحث عن مكان لتبدأ منه.' : 'Find a place to begin.'}</h2>
          </div>
          <Link className="inline-link" to={href('/programs')}>
            {locale === 'ar' ? 'كل البرامج' : 'All programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="program-grid wrap">
          {programs.map((program) => (
            <article className="program-card" key={program.id}>
              <div className="program-mark" aria-hidden="true">
                {program.mark}
              </div>
              <p className="eyebrow eyebrow-blue">
                <span /> {locale === 'ar' ? 'مسار تعليمي' : 'LEARNING PATHWAY'}
              </p>
              <h2>{program.title[locale]}</h2>
              <p>{program.summary[locale]}</p>
              <Link className="inline-link" to={href(`/${program.id}`)}>
                {locale === 'ar' ? 'استكشف هذا البرنامج' : 'Explore this program'} <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="callout section">
        <div className="wrap callout-inner">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'خطوتك التالية' : 'YOUR NEXT STEP'}
          </p>
          <h2>{locale === 'ar' ? 'جاهز لبدء التعلم؟' : 'Ready to start learning?'}</h2>
          <p>
            {locale === 'ar'
              ? 'راجع متطلبات القبول واختر الدورة المناسبة لبدء رحلتك التعليمية معنا.'
              : 'Review the admissions information and choose a course to begin your registration.'}
          </p>
          <Link className="button button-light" to={href('/admissions')}>
            {locale === 'ar' ? 'معلومات القبول' : 'View admissions'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

export function AboutPage() {
  const { locale, href } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'من نحن | TKA Egypt' : 'About Us | TKA Egypt';
  }, [locale]);

  return (
    <>
      <Hero
        className="hero-about"
        image={aboutHero}
        eyebrow={locale === 'ar' ? 'عن TKA EGYPT' : 'ABOUT TKA EGYPT'}
        title={
          locale === 'ar' ? (
            <>
              مكان للتعلم.
              <br />
              مساحة للإبداع.
            </>
          ) : (
            <>
              A place to learn.
              <br />
              A space to create.
            </>
          )
        }
        copy={
          locale === 'ar'
            ? 'نجمع بين التعلم والتقنية لمساعدة كل متعلم على تحويل الفضول إلى ثقة والأفكار إلى واقع عملي ملموس.'
            : 'We bring learning and technology together—helping every learner turn curiosity into confidence and ideas into action.'
        }
        action={{
          href: href('/programs'),
          label: locale === 'ar' ? 'استكشف برامجنا' : 'Explore our programs',
        }}
      />

      <section className="section wrap about-story">
        <p className="eyebrow eyebrow-blue">
          <span /> {locale === 'ar' ? 'نهجنا' : 'OUR APPROACH'}
        </p>
        <div>
          <h2>
            {locale === 'ar' ? (
              <>
                التعلم يصبح قويًا
                <br />
                عندما يكون واقعياً.
              </>
            ) : (
              <>
                Learning is powerful
                <br />
                when it becomes real.
              </>
            )}
          </h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? 'في TKA Egypt، يستكشف المتعلم التقنية من خلال التدريب الموجّه وحل المشكلات إبداعياً والمشاريع التي تجعل المعرفة ذات معنى حقيقي.'
              : 'At TKA Egypt, learners explore technology through guided practice, creative problem-solving, and projects that make knowledge meaningful.'}
          </p>
        </div>
      </section>

      <section className="about-values wrap">
        <article>
          <span>01</span>
          <h3>{locale === 'ar' ? 'استكشف' : 'Explore'}</h3>
          <p>
            {locale === 'ar'
              ? 'اطرح الأسئلة، واكتشف الإمكانيات، وابنِ شغف الفضول المعرفي.'
              : 'Ask questions, discover possibilities, and build curiosity.'}
          </p>
        </article>
        <article>
          <span>02</span>
          <h3>{locale === 'ar' ? 'أبدع' : 'Create'}</h3>
          <p>
            {locale === 'ar'
              ? 'حوّل الأفكار النظرية إلى مشاريع عملية عبر التعلم التفاعلي الموجه.'
              : 'Turn ideas into practical projects through guided learning.'}
          </p>
        </article>
        <article>
          <span>03</span>
          <h3>{locale === 'ar' ? 'انمو' : 'Grow'}</h3>
          <p>
            {locale === 'ar'
              ? 'ابنِ مهاراتك خطوة بخطوة وتقدم نحو مستقبلك بثقة واقتدار.'
              : 'Build skills step by step and move forward with confidence.'}
          </p>
        </article>
      </section>

      <section className="section callout">
        <div className="wrap callout-inner">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'تعلّم مع TKA' : 'LEARN WITH TKA'}
          </p>
          <h2>{locale === 'ar' ? 'استكشف المسارات التعليمية المتاحة.' : 'Explore the learning pathways.'}</h2>
          <Link className="button button-light" to={href('/programs')}>
            {locale === 'ar' ? 'عرض البرامج' : 'View programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

export function ProgramsPage() {
  const { locale, href } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'البرامج التعليمية | TKA Egypt' : 'Programs | TKA Egypt';
  }, [locale]);

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'TKA EGYPT' : 'TKA EGYPT'}
          </p>
          <h1>{locale === 'ar' ? 'البرامج التعليمية' : 'Programs'}</h1>
          <p>
            {locale === 'ar'
              ? 'استكشف المسارات التعليمية المتنوعة التي تقدمها TKA Egypt لجميع الفئات.'
              : 'Explore the learning pathways currently presented by TKA Egypt.'}
          </p>
        </div>
      </section>

      <section className="section">
        <div className="program-grid wrap">
          {programs.map((program) => (
            <article className="program-card" key={program.id}>
              <div className="program-mark" aria-hidden="true">
                {program.mark}
              </div>
              <p className="eyebrow eyebrow-blue">
                <span /> {locale === 'ar' ? 'مسار تعليمي' : 'LEARNING PATHWAY'}
              </p>
              <h2>{program.title[locale]}</h2>
              <p>{program.summary[locale]}</p>
              <Link className="inline-link" to={href(`/${program.id}`)}>
                {locale === 'ar' ? 'استكشف هذا البرنامج' : 'Explore this program'} <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

export function ProgramDetailPage({ programId }: { programId: string }) {
  const { locale, href } = useLocale();
  const program = programs.find((p) => p.id === programId) || programs[0];

  useEffect(() => {
    document.title = `${program.title[locale]} | TKA Egypt`;
  }, [program, locale]);

  return (
    <>
      <Hero
        className="hero-program"
        image={heroTka}
        eyebrow={locale === 'ar' ? 'مسار تعليمي متميز' : 'TKA LEARNING PATHWAY'}
        title={program.title[locale]}
        copy={program.summary[locale]}
        action={{
          href: href(`/admissions?program=${program.id}`),
          label: locale === 'ar' ? 'بدء التسجيل' : 'Start registration',
        }}
      />

      <section className="section wrap program-detail">
        <p className="eyebrow eyebrow-blue">
          <span /> {locale === 'ar' ? 'عن هذا المسار' : 'ABOUT THIS PATHWAY'}
        </p>
        <div>
          <h2>{locale === 'ar' ? 'التعلم من خلال الممارسة العملية.' : 'Learning through practice.'}</h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? `يقدم هذا المسار برنامج ${program.title[locale]} وفق منهج تفاعلي حديث. ستُنشر تفاصيل المحتوى والجدول الزمني ومتطلبات الالتحاق عند اعتمادها رسميًا.`
              : `This page introduces the ${program.title[locale]} pathway. Course content, eligibility, schedules, and other details will be published here when approved by TKA Egypt.`}
          </p>
          <Link className="inline-link" to={href('/programs')}>
            {locale === 'ar' ? 'العودة إلى كل البرامج' : 'Back to all programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

interface LiveCourseOption {
  id: string;
  title: string;
}

type AdmissionNotice = { kind: 'success' | 'error'; message: string } | null;

// Humanize common server errors into plain Arabic guidance instead of raw English strings.
function humanizeAdmissionError(error: { message?: string } | null | undefined): { ar: string; en: string } {
  const raw = error?.message || '';
  if (/row-level security|42501|permission denied/i.test(raw)) {
    return {
      ar: 'غير مصرح بإرسال الطلب من هذا الحساب. سجّل الدخول بحساب المتقدم نفسه أو تواصل مع إدارة الأكاديمية.',
      en: 'This account is not permitted to submit an application. Sign in with the applicant account or contact the academy.',
    };
  }
  if (/failed to fetch|network|load failed/i.test(raw)) {
    return {
      ar: 'تعذر الاتصال بخادم الأكاديمية. تحقق من اتصالك ثم أعد المحاولة دون إعادة إدخال البيانات.',
      en: 'Could not reach the academy server. Check your connection and retry without re-entering data.',
    };
  }
  return {
    ar: `تعذر إرسال طلب الالتحاق: ${raw} — لم يُسجل الطلب. حافظنا على بياناتك في النموذج، يرجى إعادة المحاولة أو التواصل مع الإدارة.`,
    en: `Application submission failed: ${raw} — nothing was recorded. Your form data was kept, please retry or contact the academy.`,
  };
}

export function AdmissionsPage() {
  const { locale, href } = useLocale();
  const { user } = useAuth();

  // Live course catalog (the admissions row must reference a real course id).
  const [courses, setCourses] = useState<LiveCourseOption[]>([]);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [notice, setNotice] = useState<AdmissionNotice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAdmissionId, setSubmittedAdmissionId] = useState<string | null>(null);

  useEffect(() => {
    document.title = locale === 'ar' ? 'القبول والتسجيل | TKA Egypt' : 'Admissions | TKA Egypt';
  }, [locale]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase.from('courses').select('id, title').eq('published', true);
        if (cancelled) return;
        if (error) throw error;
        setCourses((data as LiveCourseOption[]) ?? []);
      } catch (err: any) {
        if (!cancelled) setCoursesError(err?.message || String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const formData = new FormData(event.currentTarget);
    const courseId = String(formData.get('program') || '');

    if (!isSupabaseConfigured || !supabase) {
      setNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'الواجهة الخلفية غير موصولة؛ لا يمكن تسجيل الطلب الآن. لم يُفقد أي شيء، بياناتك تبقى في النموذج.'
            : 'Backend is not connected; the application cannot be recorded now. Nothing was lost — your data stays in the form.',
      });
      return;
    }

    if (!user) {
      setNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'تقديم طلب الالتحاق يتطلب تسجيل الدخول أولاً ليُسجل باسمك في سجل القبول. بيانات النموذج محفوظة ولم تُرسل لنظام التجريبي.'
            : 'Submitting an admission requires signing in first so the application is recorded under your identity. Your form data is kept and was not sent anywhere.',
      });
      return;
    }

    if (!courseId) {
      setNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'يرجى اختيار البرنامج الدراسي قبل الإرسال.'
            : 'Please choose a program before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      // Writes only the columns sanctioned by 07-domain-data-model.md / 09-api-contracts.md:
      // identity comes from the signed-in account; no client-sent role/status; `pending`
      // is applied by the server default and enforced by `admissions_insert_own` RLS.
      const payload = {
        kind: 'student_course' as const,
        course_id: courseId,
        applicant_user_id: user.id,
        submitted_by: user.id,
      };
      const { data, error } = await supabase.from('admissions').insert(payload).select('id').single();

      if (error) throw error;

      const admissionId: string = data?.id ?? '';
      setSubmittedAdmissionId(admissionId || null);
      setNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم استلام طلب التحاق بنجاح وحُفظ في سجل القبول رقم ${admissionId.slice(0, 8)}… — حالته الآن: بانتظار مراجعة لجنة القبول. سيتواصل المسؤول عبر قناة الاتصال المسجلة.`
            : `Application received and recorded in the admissions register (${admissionId.slice(0, 8)}…) — status: pending review. The admissions committee will contact you through the registered channel.`,
      });
    } catch (err: any) {
      const humanized = humanizeAdmissionError(err);
      setNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? humanized.ar
            : humanized.en,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'خطوتك التالية' : 'TAKE YOUR NEXT STEP'}
          </p>
          <h1>{locale === 'ar' ? 'القبول والتسجيل' : 'Admissions'}</h1>
          <p>
            {locale === 'ar'
              ? 'راجع متطلبات وشروط الالتحاق واختر البرنامج المناسب لبدء إجراءات التسجيل.'
              : 'Review the registration information and choose a course to continue.'}
          </p>
        </div>
      </section>

      <section className="section wrap form-layout">
        <div>
          <p className="eyebrow eyebrow-blue">
            <span /> {locale === 'ar' ? 'تسجيل الكورسات' : 'COURSE REGISTRATION'}
          </p>
          <h2>{locale === 'ar' ? 'ابدأ طلب التحاقك.' : 'Start your registration.'}</h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? 'يتطلب تسجيل الكورسات تقديم بيانات الطالب وولي الأمر. تُعالج الطلبات عبر لجنة القبول الرسمية للأكاديمية وفق معايير الأمان والخصوصية المعتمدة.'
              : 'Course registration requires student and guardian details. Applications are reviewed and approved according to academy standards.'}
          </p>
          <div className="notice" style={{ marginTop: 20 }}>
            {locale === 'ar'
              ? 'تتم مراجعة طلبات القبول واعتمادها من قبل إدارة الأكاديمية قبل تفعيل حساب الطالب ومجموعته الدراسية. يُسجَّل الطلب باسم حسابيك من المصادقة، ولا تُخزَّن بيانات الاتصال المدخلة هنا إلا عبر خدمة التشفير الموثوقة عند اعتمادها.'
              : 'Applications are reviewed and approved by academy supervisors before activating student groups. The application is recorded under your signed-in account identity; submitted contact details are not stored in the register except through the trusted encrypted channel once approved.'}
          </div>
        </div>

        {notice && <StatusPanel kind={notice.kind === 'error' ? 'error' : 'success'} message={notice.message} />}

        <form className="panel-form" onSubmit={handleSubmit}>
          <label>
            {locale === 'ar' ? 'اختر البرنامج الدراسي' : 'Select Program'}
            <select name="program" required defaultValue="">
              <option value="" disabled>
                {locale === 'ar'
                  ? courses.length === 0
                    ? 'لا توجد كورسات منشورة حالياً'
                    : 'اختر برنامجًا...'
                  : courses.length === 0
                    ? 'No published courses yet'
                    : 'Choose a program...'}
              </option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {coursesError && (
            <StatusPanel kind="error" message={`${locale === 'ar' ? 'تعذر قراءة كتالوج الكورسات' : 'Failed to load course catalog'}: ${coursesError}`} />
          )}
          <label>
            {locale === 'ar' ? 'اسم الطالب بالكامل' : 'Student Full Name'}
            <input type="text" name="student-name" required autoComplete="name" />
          </label>
          <label>
            {locale === 'ar' ? 'البريد الإلكتروني للتواصل' : 'Contact Email'}
            <input type="email" name="email" required autoComplete="email" />
          </label>
          <button className="button button-blue" type="submit" disabled={submitting || submittedAdmissionId !== null}>
            {submitting
              ? locale === 'ar' ? 'جارٍ إرسال الطلب…' : 'Submitting…'
              : submittedAdmissionId
                ? locale === 'ar' ? 'تم استلام الطلب' : 'Application received'
                : locale === 'ar' ? 'إرسال طلب الالتحاق' : 'Submit Application'}{' '}
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </section>
    </>
  );
}

export function PrivacyPage() {
  const { locale } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'سياسة الخصوصية | TKA Egypt' : 'Privacy Policy | TKA Egypt';
  }, [locale]);

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span /> {locale === 'ar' ? 'الأمان والخصوصية' : 'SECURITY & PRIVACY'}
          </p>
          <h1>{locale === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}</h1>
          <p>
            {locale === 'ar'
              ? 'التزامنا الصارم بحماية بيانات الطلاب وأولياء الأمور وفق أعلى معايير أمن المعلومات.'
              : 'Our commitment to protecting student and guardian data with the highest security standards.'}
          </p>
        </div>
      </section>

      <section className="section wrap">
        <div style={{ maxWidth: 780 }}>
          <h2>{locale === 'ar' ? 'حماية البيانات وخصوصية المستخدم' : 'Data Protection & User Privacy'}</h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? 'تلتزم أكاديمية TKA Egypt بالحفاظ على سرية وخصوصية كافة المعلومات الشخصية والأكاديمية. لا تتم مشاركة أية بيانات حساسة أو أرقام قومية أو معلومات اتصال مع أي جهة خارجية دون تفويض صريح.'
              : 'TKA Egypt is committed to safeguarding personal and academic information. No sensitive personal data, national IDs, or contact information are shared without explicit authorization.'}
          </p>
        </div>
      </section>
    </>
  );
}
