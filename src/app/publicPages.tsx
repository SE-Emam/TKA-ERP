import { useEffect, useState, useRef, useLayoutEffect, lazy, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import heroTka from '../assets/hero-tka.webp';
import aboutHero from '../assets/about-hero.webp';
import techEnglishHero from '../assets/tech-english-hero.webp';
import techEnglishStage1 from '../assets/tech-english-stage1.webp';
import techEnglishStage2 from '../assets/tech-english-stage2.webp';
import techEnglishStage3 from '../assets/tech-english-stage3.webp';
import techEnglishStage4 from '../assets/tech-english-stage4.webp';
import techMakersTrack1 from '../assets/tech-makers-track1.webp';
import techMakersTrack2 from '../assets/tech-makers-track2.webp';
import techMakersTrack3 from '../assets/tech-makers-track3.webp';
import { useLocale } from '../i18n/locale';
import { useAuth } from '../features/auth/AuthProvider';
import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { StatusPanel } from '../components/shared/StatusPanel';
import { TechnoMathContent } from '../features/programs/TechnoMathContent';
// The digitalization page is closed (owner decision 2026-12-21), so its copy is
// loaded only if the owner re-shows the programme: a closed page must not ship
// its content to every visitor.
const DigitalizationContent = lazy(() =>
  import('../features/programs/DigitalizationContent').then((m) => ({ default: m.DigitalizationContent })),
);
import '../pages/admissions-form.css';
import '../pages/contact-request.css';
import '../styles/tech-english.css';
import { humanizeErrorMessage } from '../lib/errors';
import { readContactRequestGate } from '../lib/contactRequestGate';
import { isClosedProgrammeSlug, resolveRegistrationCourseSlug } from '../lib/registrationSelection';
import {
  ageBandMessage,
  arabicNameError,
  isStudyMode,
  isStudyPrivacy,
  programmeLabel,
} from '../lib/registrationFields';
import { CONTACT_LABELS, FACEBOOK_URL, whatsappUrlFor } from '../lib/contactChannels';
// The preview route's own rules and copy (owner decision 2026-12-20).
import { previewNotice, previewReceipt, previewSendsApplication } from '../lib/previewRoute';
import { IconFacebook, IconWhatsApp } from '../features/student/icons';
import { ProgramFaq } from '../features/programs/ProgramFaq';
// The age band the programme actually accepts: the same two numbers the
// registration form checks and the database carries, read from one place so the
// page cannot drift from the form (UX report, finding 2).
import { MAX_AGE, MIN_AGE } from '../features/placement-test/placementForm';

export interface ProgramItem {
  id: string;
  title: { ar: string; en: string };
  summary: { ar: string; en: string };
  /** Search-engine description for the programme page; falls back to the summary. */
  metaDescription?: { ar: string; en: string };
  mark: string;
  /**
   * Owner directive 2026-12-16, extended 2026-12-21: a programme the owner has
   * not made visible stays in the catalogue with its content and copy intact,
   * but it is hidden from every public list and has no route at all — its direct
   * address answers the site's not-found screen in both languages. Flip back to
   * true/absent to show it, and to give it its address again.
   */
  visible?: boolean;
}

export const programs: ProgramItem[] = [
  {
    id: 'tech-makers',
    title: { ar: 'تك ميكرز', en: 'Tech Makers' },
    summary: {
      ar: 'استكشف التكنولوجيا من خلال الممارسة العملية وحل المشكلات الإبداعي والمشاريع الواقعية.',
      en: 'Explore technology through guided practice, creative problem-solving, and projects.',
    },
    mark: 'TM',
  },
  {
    id: 'techno-math',
    title: { ar: 'تكنو ماث', en: 'Techno Math' },
    summary: {
      ar: 'اكتشف المفاهيم الرياضية عبر مسار تعليمي تطبيقي مرتبط بالتقنية والحوسبة.',
      en: 'Discover mathematical ideas through a practical, technology-connected learning path.',
    },
    mark: 'TM',
  },
  {
    id: 'tech-english',
    title: { ar: 'تك إنجلش', en: 'Tech English' },
    summary: {
      ar: 'ابنِ مهارات التواصل باللغة الإنجليزية في سياق تقني وعملي متقدم.',
      en: 'Build English communication skills through a learning path connected to technology.',
    },
    mark: 'TE',
  },
  {
    id: 'digitalization',
    visible: false,
    title: { ar: 'التحول الرقمي (Digitalization)', en: 'Digitalization' },
    summary: {
      ar: 'اكتشف الأدوات الرقمية الحديثة والمهارات التطبيقية لعالم متسارع التغير.',
      en: 'Explore digital tools and practical skills for a changing world.',
    },
    metaDescription: {
      ar: 'برنامج التحول الرقمي والذكاء الاصطناعي للخريجين: ثلاثة مستويات، 108 ساعة على 9 أشهر، من ICDL وأساسيات الذكاء الاصطناعي إلى الأتمتة ووكلاء AI في الإدارة والحسابات، بمشروع تخرّج لكل مستوى.',
      en: 'A digital transformation and artificial intelligence programme for graduates: three levels, 108 hours over nine months, from ICDL and AI basics to automation and AI agents in administration and accounting, with a graduation project in every level.',
    },
    mark: 'DX',
  },
  {
    id: 'free-courses',
    visible: false,
    title: { ar: 'الدورات المجانية (Free Courses)', en: 'Free Courses' },
    summary: {
      ar: 'فرص تعليمية مجانية ووصول إلى محتوى الدورات بعد تفعيل التسجيل الأكاديمي.',
      en: 'Explore free learning opportunities and access course content after registration activation.',
    },
    mark: 'FC',
  },
];

export const visiblePrograms: ProgramItem[] = programs.filter((p) => p.visible !== false);

/** Slugs hidden from public lists/pickers until the owner re-shows them. */
export const hiddenProgramSlugs: ReadonlySet<string> = new Set(
  programs.filter((p) => p.visible === false).map((p) => p.id),
);

interface HeroProps {
  title: ReactNode;
  copy?: string;
  image: string;
  action?: { href: string; label: string };
  className?: string;
}

function Hero({ title, copy, image, action, className = '' }: HeroProps) {
  return (
    <section
      className={`hero ${className}`}
      style={{ '--hero-image': `url('${image}')` } as React.CSSProperties}
    >
      <div className="hero-shade" />
      <div className="hero-content wrap">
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
            <h2>{locale === 'ar' ? 'ابحث عن مكان لتبدأ منه.' : 'Find a place to begin.'}</h2>
          </div>
        </div>
        <div className="program-grid wrap">
          {visiblePrograms.map((program) => (
            <article className="program-card" key={program.id}>
              <div className="program-mark" aria-hidden="true">
                {program.mark}
              </div>
              <h2>{program.title[locale]}</h2>
              {program.id === 'techno-math' && (
                <p className="track-ages">
                  {locale === 'ar' ? 'من 7 سنوات إلى 14 سنة' : 'Ages 7 to 14'}
                </p>
              )}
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
          <h2>{locale === 'ar' ? 'استكشف المسارات التعليمية المتاحة.' : 'Explore the learning pathways.'}</h2>
          <Link className="button button-light" to={href('/programs')}>
            {locale === 'ar' ? 'شوف البرامج' : 'View programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

/**
 * The one line that tells each programme apart (owner-approved 2026-12-18,
 * relayed on the academy line: «موافق علي صياغه الرئيسيه والبرامج»; the plan
 * places this material on /programs).
 *
 * The owner's wording, verbatim, in both locales. A programme without an
 * approved line shows nothing extra: no line is invented for it.
 */
const PROGRAM_DIFFERENTIATOR: Record<string, Record<'ar' | 'en', string>> = {
  'tech-makers': {
    ar: 'من أول لعبة بـScratch لحد موقع ووكلاء ذكاء اصطناعي — سلم كامل بيتبني خطوة خطوة.',
    en: 'From a first game in Scratch to a website and AI agents — a full ladder built step by step.',
  },
  'techno-math': {
    ar: 'رياضيات بتتفهم بالتطبيق والتفكير، مش بالحفظ.',
    en: 'Math understood through application and thinking, not memorization.',
  },
  'tech-english': {
    ar: 'إنجليزي بيتعلم بالممارسة والاستخدام، مش بالقواعد بس.',
    en: 'English learned through practice and use, not grammar alone.',
  },
};

export function ProgramsPage() {
  const { locale, href } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'البرامج التعليمية | TKA Egypt' : 'Programs | TKA Egypt';
  }, [locale]);

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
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
          {visiblePrograms.map((program) => (
            <article className="program-card" key={program.id}>
              <div className="program-mark" aria-hidden="true">
                {program.mark}
              </div>
              <h2>{program.title[locale]}</h2>
              {PROGRAM_DIFFERENTIATOR[program.id] && (
                <p style={{ color: 'var(--ink)', fontWeight: 600 }}>
                  {PROGRAM_DIFFERENTIATOR[program.id][locale]}
                </p>
              )}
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

// Tech Makers marketing page (owner-supplied Arabic copy, Nov 2026).
// Rendered only for programId === 'tech-makers'; other programs keep the
// generic placeholder. Uses the official src/styles/styles.css classes only
// (program-detail, about-values, program-grid/program-card, callout).
function TechMakersTrackCard({
  image,
  mark,
  ages,
  title,
  focus,
  track,
  locale,
  href,
  onExplore,
}: {
  image?: string;
  mark: string;
  ages: string;
  title: string;
  focus: string;
  track: string;
  locale: 'ar' | 'en';
  href: (to: string) => string;
  onExplore: (track: string) => void;
}) {
  return (
    <article className="program-card">
      {image && (
        <div className="tm-track-thumb">
          <img src={image} alt={title} loading="lazy" />
        </div>
      )}
      <div className="program-mark" aria-hidden="true">
        {mark}
      </div>
      <h2>{title}</h2>
      <p className="track-ages">{ages}</p>
      <p>{focus}</p>
      <button type="button" className="inline-link" onClick={() => onExplore(track)}>
        {locale === 'ar' ? 'شوف المسار' : 'Explore this track'} <span aria-hidden="true">→</span>
      </button>
      <Link
        className="inline-link"
        to={href(`/admissions?program=tech-makers&track=${track}`)}
      >
        {locale === 'ar' ? 'سجّل في المسار ده' : 'Register in this track'} <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}

// Owner-approved working structure (2026-12-14, reaffirmed 2026-12-16):
// inside every Tech Makers age track the student moves through four levels,
// three months each, two hours a week in one or two sessions by absorption.
// Passing is by evaluation and a graduation project, not by duration: a
// level may extend (up to about five months) until absorption. Extra tools
// inside each level and continuous guardian evaluation reports.
// Owner rule 2026-12-16: no component outside the site design system, so
// this roadmap is built only from existing site classes (program-section,
// section-heading, about-values, eyebrow, notice, button) and tokens.
const TECH_MAKERS_TRACKS: Record<string, { title: { ar: string; en: string }; ages: { ar: string; en: string } }> = {
  explorers: {
    title: { ar: 'مسار المستكشفين – Explorers', en: 'Explorers' },
    ages: { ar: '8 – 10 سنوات', en: '8 – 10 years' },
  },
  builders: {
    title: { ar: 'مسار الصنّاع – Builders', en: 'Builders' },
    ages: { ar: '11 – 13 سنة', en: '11 – 13 years' },
  },
  innovators: {
    title: { ar: 'مسار المبتكرين – Innovators', en: 'Innovators' },
    ages: { ar: '14 – 16 سنة', en: '14 – 16 years' },
  },
};

const TECH_MAKERS_LEVELS: Record<'ar' | 'en', { title: string; content: string; duration: string }[]> = {
  ar: [
    {
      title: 'المستوى الأول – البداية الصحيحة',
      content: 'Scratch + Canva، مع أدوات إضافية داخل المستوى.',
      duration: 'مدة المستوى: 3 شهور',
    },
    {
      title: 'المستوى الثاني – من اللعب إلى التطبيق',
      content: 'App Inventor + الذكاء الاصطناعي، مع أدوات إضافية داخل المستوى.',
      duration: 'مدة المستوى: 3 شهور',
    },
    {
      title: 'المستوى الثالث – البرمجة الحقيقية',
      content: 'Python، مع أدوات إضافية داخل المستوى.',
      duration: 'مدة المستوى: 3 شهور',
    },
    {
      title: 'المستوى الرابع – صانع المستقبل',
      content: 'Web (HTML/CSS/JS) + AI Agents + أمن المعلومات، مع أدوات إضافية داخل المستوى.',
      duration: 'مدة المستوى: 3 شهور',
    },
  ],
  en: [
    {
      title: 'Level 1 – The Right Start',
      content: 'Scratch + Canva, with extra tools inside the level.',
      duration: 'Level duration: 3 months',
    },
    {
      title: 'Level 2 – From Play to Application',
      content: 'App Inventor + AI, with extra tools inside the level.',
      duration: 'Level duration: 3 months',
    },
    {
      title: 'Level 3 – Real Programming',
      content: 'Python, with extra tools inside the level.',
      duration: 'Level duration: 3 months',
    },
    {
      title: 'Level 4 – Future Maker',
      content: 'Web (HTML/CSS/JS) + AI Agents + information security, with extra tools inside the level.',
      duration: 'Level duration: 3 months',
    },
  ],
};

function TechMakersLevelsGrid({ locale }: { locale: 'ar' | 'en' }) {
  return (
    <section className="about-values wrap">
      {TECH_MAKERS_LEVELS[locale].map((level, index) => (
        <article key={level.title}>
          <span>{String(index + 1).padStart(2, '0')}</span>
          <h3>{level.title}</h3>
          <p>{level.content}</p>
          <p>{level.duration}</p>
        </article>
      ))}
    </section>
  );
}

function TechMakersLevelsIntro({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <p className="intro-copy">
      {isAr
        ? 'داخل كل مسار أربعة مستويات، مدة كل مستوى 3 شهور، بمعدل ساعتين أسبوعيًا في حصة واحدة أو حصتين حسب الاستيعاب. الانتقال من مستوى للتالي بالتقييم ومشروع التخرج، لا بالمدة: قد يمتد المستوى حتى الاستيعاب الكامل، وتقارير تقييم مستمرة تصل لولي الأمر.'
        : 'Inside every track there are four levels, three months each, at two hours a week in one or two sessions depending on absorption. Moving to the next level is by evaluation and a graduation project, not by duration: a level may extend until full absorption, with continuous evaluation reports to the guardian.'}
    </p>
  );
}

function TrackRoadmapSection({
  track,
  locale,
  href,
  onClose,
}: {
  track: string;
  locale: 'ar' | 'en';
  href: (to: string) => string;
  onClose: () => void;
}) {
  const isAr = locale === 'ar';
  const info = TECH_MAKERS_TRACKS[track];
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [track]);
  if (!info) return null;
  return (
    <section className="section program-section" ref={sectionRef} aria-label={info.title[locale]}>
      <div className="wrap section-heading">
        <div>
          <h2>{info.title[locale]}</h2>
          <p className="track-ages">{info.ages[locale]}</p>
          <TechMakersLevelsIntro locale={locale} />
        </div>
      </div>
      <TechMakersLevelsGrid locale={locale} />
      <div className="wrap">
        <p className="notice">
          {isAr
            ? 'يُحدد قبول الطالب ومساره التعليمي ومستوى البداية بعد تقييم مبدئي لمستواه المعرفي والإدراكي.'
            : 'Admission, track placement, and the starting level follow an initial assessment of the student’s knowledge and cognitive level.'}
        </p>
        <Link className="button button-blue" to={href(`/admissions?program=tech-makers&track=${track}`)}>
          {isAr ? 'سجّل في المسار ده' : 'Register in this track'}
        </Link>{' '}
        <button type="button" className="button" onClick={onClose}>
          {isAr ? 'رجوع' : 'Back'}
        </button>
      </div>
    </section>
  );
}

function TechMakersContent({ locale, href }: { locale: 'ar' | 'en'; href: (to: string) => string }) {
  const isAr = locale === 'ar';
  const [roadmapTrack, setRoadmapTrack] = useState<string | null>(null);

  const featureItems = isAr
    ? [
        ['01', 'التعلم بالمشاريع', 'كل مرحلة تنتهي بمشروع تطبيقي، لا بمجرد دروس نظرية.'],
        ['02', 'بيئة آمنة ومحفزة', 'تفاعل مباشر بين المدرب والطلاب في بيئة تحترم التجربة والخطأ.'],
        ['03', 'تقسيم دقيق للفئات', 'مستويات عمرية ومعرفية مدروسة لكل مجموعة.'],
        ['04', 'مهارات حقيقية للمستقبل', 'تفكير منطقي وحل مشكلات ووعي تقني يدوم.'],
        ['05', 'ذكاء اصطناعي لكل عمر', 'دمج أدوات الذكاء الاصطناعي بشكل يناسب سن الطالب.'],
        ['06', 'استقلال وشجاعة', 'تشجيع التفكير المستقل وتقليص الخوف من الخطأ.'],
        ['07', 'احترام الفروق الفردية', 'دعم الإبداع واختلاف كل طالب في الإيقاع والاهتمام.'],
      ]
    : [
        ['01', 'Project-based learning', 'Every stage ends in a hands-on project, not just lessons.'],
        ['02', 'A safe, motivating space', 'Direct coach interaction that respects trial and error.'],
        ['03', 'Precise grouping', 'Studied age and knowledge levels for each group.'],
        ['04', 'Real future skills', 'Logical thinking, problem-solving, lasting tech awareness.'],
        ['05', 'AI for every age', 'AI tools introduced in a way that fits the student’s age.'],
        ['06', 'Independence and courage', 'Independent thinking, with less fear of making mistakes.'],
        ['07', 'Respect for differences', 'Supporting each student’s own pace, voice, and interests.'],
      ];

  const impactItems = isAr
    ? [
        ['01', 'تفكير منظّم ومنطقي', 'يبدأ الطفل بتقسيم المشكلة إلى خطوات واضحة.'],
        ['02', 'ثقة أعلى بالنفس', 'يرى نتيجة عمله ويجرؤ على المحاولة مرة أخرى.'],
        ['03', 'مهارات إبداع', 'يحوّل أفكاره إلى مشاريع وتطبيقات يصممها بنفسه.'],
        ['04', 'حل المشكلات', 'يكتسب أدوات للتعامل مع التحديات بدلًا من تجنبها.'],
        ['05', 'استخدام واعٍ للتكنولوجيا', 'يميّز بين الاستخدام المفيد والاستهلاك العشوائي.'],
        ['06', 'مشاريع حقيقية', 'يبني تطبيقات وألعابًا يعرضها ويتابع تطويرها.'],
        ['07', 'تفكير مستقبلي', 'يستعد لمهارات وتخصصات يحتاجها الغد.'],
      ]
    : [
        ['01', 'Organized, logical thinking', 'Breaking problems into clear, manageable steps.'],
        ['02', 'More self-confidence', 'Seeing real results and daring to try again.'],
        ['03', 'Creative skills', 'Turning his own ideas into projects he designs himself.'],
        ['04', 'Problem-solving', 'Tools for facing challenges instead of avoiding them.'],
        ['05', 'Mindful tech use', 'Telling useful use apart from idle consumption.'],
        ['06', 'Real projects', 'Apps and games he builds, shows, and keeps improving.'],
        ['07', 'Future thinking', 'Skills and directions that tomorrow needs.'],
      ];

  const methodItems = isAr
    ? [
        ['01', 'التعلم بالمشاريع', 'المشروع هو المحك والوسيلة في آنٍ واحد.'],
        ['02', 'التفاعل المباشر', 'حوار حي بين المدرب والطلاب في كل حصة.'],
        ['03', 'تقسيم الفئات العمرية', 'كل مجموعة تتعلم بإيقاع يناسبها.'],
        ['04', 'التعلم بالممارسة', 'التطبيق قبل النظرية حيثما أمكن.'],
        ['05', 'تشجيع مستمر', 'تحفيز إيجابي يبني الرغبة في الاستمرار.'],
        ['06', 'عقلية حل المشكلات', 'التركيز على «كيف نحلها» بدل الحفظ.'],
        ['07', 'بيئة آمنة للتجربة', 'دعم الإبداع والتجربة دون قمع الخطأ.'],
      ]
    : [
        ['01', 'Project-based learning', 'The project is both the test and the tool.'],
        ['02', 'Live interaction', 'Direct dialogue in every session.'],
        ['03', 'Age grouping', 'Each group learns at its own fitting pace.'],
        ['04', 'Learning by practice', 'Hands-on work before theory where possible.'],
        ['05', 'Continuous encouragement', 'Positive motivation that keeps the drive alive.'],
        ['06', 'Problem-solving mindset', 'Focusing on “how do we solve it” over memorizing.'],
        ['07', 'A safe space to try', 'Creativity and experiment, without fear of error.'],
      ];

  const valuesGrid = (items: string[][]) => (
    <section className="about-values wrap">
      {items.map(([num, title, copy]) => (
        <article key={num}>
          <span>{num}</span>
          <h3>{title}</h3>
          <p>{copy}</p>
        </article>
      ))}
    </section>
  );

  return (
    <>
      {/* About this pathway */}
      <section className="section wrap program-detail">
        <div>
          <h2>
            {isAr ? (
              <>
                مسار تعليمي متدرّج
                <br />
                يرافق الطالب خطوة بخطوة.
              </>
            ) : (
              <>
                A stepped pathway
                <br />
                that walks with the student.
              </>
            )}
          </h2>
          <p className="intro-copy">
            {isAr
              ? 'برنامج Tech Makers هو المسار التعليمي المتدرّج في TKA-Egypt للأطفال والناشئين من سن 8 إلى 16 سنة، صُمم ليرافق الطالب خطوة بخطوة من الأساسيات إلى بناء المشاريع والتخصصات المتقدمة مستقبلًا. ويقوم البرنامج على التعلم التفاعلي، والمشاريع العملية، وتنمية التفكير الإبداعي، وبناء الثقة والمهارات المستقبلية.'
              : 'Tech Makers is the stepped learning pathway at TKA-Egypt for children and teens aged 8 to 16. It is designed to walk with the student step by step, from the fundamentals to building projects and advanced specializations later on. The program rests on interactive learning, hands-on projects, creative thinking, and building confidence and future skills.'}
          </p>
          <p className="intro-copy">
            {isAr
              ? 'لأننا لا نعلّم الطفل لغة برمجة فقط، بل نبني لديه عقلية تقنية متكاملة: التفكير المنطقي، وحل المشكلات، والإبداع، والثقة بالنفس، ومهارات التواصل، والاستخدام الذكي والمسؤول للذكاء الاصطناعي.'
              : 'We do not just teach a programming language. We build a complete technical mindset: logical thinking, problem-solving, creativity, self-confidence, communication skills, and smart, responsible use of AI.'}
          </p>
          <Link className="inline-link" to={href('/programs')}>
            {isAr ? 'العودة إلى البرامج' : 'Back to programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* What sets the program apart */}
      <section className="section program-section">
        <div className="wrap section-heading">
          <div>
            <h2>{isAr ? 'سبعة أسس نبني عليها.' : 'Seven foundations we build on.'}</h2>
          </div>
        </div>
        {valuesGrid(featureItems)}
      </section>

      {/* Impact on the student */}
      <section className="section wrap program-detail">
        <div>
          <h2>
            {isAr ? (
              <>
                مهارات تظهر
                <br />
                داخل الحصة وخارجها.
              </>
            ) : (
              <>
                Skills that show up
                <br />
                in class and beyond.
              </>
            )}
          </h2>
          <p className="intro-copy">
            {isAr
              ? 'والأهم أن الطالب يبدأ في الشعور بقدرته على الابتكار والتفكير وصناعة شيء خاص به، بدلًا من مجرد استهلاك التكنولوجيا.'
              : 'Above all, the student starts to feel able to invent, to think, and to make something of his own, instead of merely consuming technology.'}
          </p>
        </div>
      </section>
      {valuesGrid(impactItems)}

      {/* Age-based tracks: three cards */}
      <section className="section program-section">
        <div className="wrap section-heading">
          <div>
            <h2>
              {isAr
                ? 'ثلاثة مسارات تعليمية متدرجة.'
                : 'Three stepped learning tracks.'}
            </h2>
          </div>
        </div>
        <div className="program-grid wrap">
          <TechMakersTrackCard
            image={techMakersTrack1}
            mark="8–10"
            ages={isAr ? '8 – 10 سنوات' : '8 – 10 years'}
            title={isAr ? 'مسار المستكشفين – Explorers' : 'Explorers'}
            focus={
              isAr
                ? 'أساسيات التفكير الحسابي، البرمجة المرئية، مفاهيم مبسطة للذكاء الاصطناعي، الاستخدام الآمن والمسؤول للتكنولوجيا، ومشاريع صغيرة ممتعة.'
                : 'Foundations of computational thinking, visual programming, simplified AI concepts, safe and responsible tech use, and small fun projects.'
            }
            track="explorers"
            locale={locale}
            href={href}
            onExplore={setRoadmapTrack}
          />
          <TechMakersTrackCard
            image={techMakersTrack2}
            mark="11–13"
            ages={isAr ? '11 – 13 سنة' : '11 – 13 years'}
            title={isAr ? 'مسار الصنّاع – Builders' : 'Builders'}
            focus={
              isAr
                ? 'الانتقال إلى البرمجة النصية، تنمية مهارات حل المشكلات، بناء تطبيقات وألعاب بسيطة، استخدام أدوات الذكاء الاصطناعي، ومشاريع عملية متدرجة.'
                : 'Moving into text-based programming, problem-solving skills, building simple apps and games, using AI tools, and graded practical projects.'
            }
            track="builders"
            locale={locale}
            href={href}
            onExplore={setRoadmapTrack}
          />
          <TechMakersTrackCard
            image={techMakersTrack3}
            mark="14–16"
            ages={isAr ? '14 – 16 سنة' : '14 – 16 years'}
            title={isAr ? 'مسار المبتكرين – Innovators' : 'Innovators'}
            focus={
              isAr
                ? 'برمجة أكثر تقدمًا، ذكاء اصطناعي تطبيقي وعلوم بيانات، مشاريع واقعية، بناء سابقة أعمال، والاستعداد للمسابقات والتخصصات المستقبلية.'
                : 'More advanced programming, applied AI and data science, real-world projects, building a portfolio, and preparation for competitions and future specializations.'
            }
            track="innovators"
            locale={locale}
            href={href}
            onExplore={setRoadmapTrack}
          />
        </div>
        <p className="wrap" style={{ color: 'var(--muted)', fontSize: '13px', marginTop: '20px' }}>
          {isAr
            ? 'يُحدد قبول الطالب ومساره التعليمي بعد تقييم مبدئي لمستواه المعرفي والإدراكي.'
            : 'Admission and track placement follow an initial assessment of the student’s knowledge and cognitive level.'}
        </p>
      </section>

      {roadmapTrack && (
        <TrackRoadmapSection
          track={roadmapTrack}
          locale={locale}
          href={href}
          onClose={() => setRoadmapTrack(null)}
        />
      )}

      {/* Level division inside every track (owner-approved structure) */}
      <section className="section wrap program-detail">
        <div>
          <h2>{isAr ? 'أربعة مستويات داخل كل مسار.' : 'Four levels inside every track.'}</h2>
          <TechMakersLevelsIntro locale={locale} />
        </div>
      </section>
      <TechMakersLevelsGrid locale={locale} />

      {/* Learning methodology */}
      <section className="section wrap program-detail">
        <div>
          <h2>
            {isAr ? (
              <>
                منهجية واضحة
                <br />
                تضع الطالب أولًا.
              </>
            ) : (
              <>
                A clear methodology,
                <br />
                student first.
              </>
            )}
          </h2>
        </div>
      </section>
      {valuesGrid(methodItems)}

      <EndOfLevelBox programId="tech-makers" locale={locale} />

      <ProgramFaq programId="tech-makers" locale={locale} />

      {/* Closing call to action */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <h2>{isAr ? 'جاهز لتبدأ رحلة Tech Makers؟' : 'Ready to start the Tech Makers journey?'}</h2>
          <Link className="button button-light" to={href('/admissions?program=tech-makers')}>
            {isAr ? 'سجّل دلوقتي' : 'Start registration'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

// Tech English Journey content — mirrors the approved static page (retired static renderer).
// Owner-approved Nov 2026: one level per view, two-column slide (text: number,
// goal over a thick rule, blue-icon axes; visual: image + outcome points).
// Pinned horizontal exploration is JS-enhanced; base stays a native snap strip.
const TE_ICONS: Record<string, ReactNode> = {
  speak: <path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H9l-5 4V6z" />,
  listen: (
    <>
      <path d="M4 13a8 8 0 0 1 16 0" />
      <rect x="3" y="13" width="4" height="6" rx="2" />
      <rect x="17" y="13" width="4" height="6" rx="2" />
    </>
  ),
  read: (
    <>
      <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z" />
      <path d="M12 6v14" />
    </>
  ),
  write: <path d="M3 21l3.5-.9L20 6.6 17.4 4 3.9 17.5 3 21z" />,
  vocab: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
    </>
  ),
  flag: (
    <>
      <path d="M5 3v18" />
      <path d="M5 4h11l-2.5 4L16 12H5" />
    </>
  ),
};

function TeIcon({ name }: { name: string }) {
  // The icons are module-local React nodes, so this renders as ordinary JSX.
  // Nothing here is ever a string from a caller, an API response or a URL.
  return (
    <svg
      className="te-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TE_ICONS[name] ?? null}
    </svg>
  );
}

interface TechEnglishLevel {
  title: string;
  goal: string;
  axes: { icon: string; label: string; text: string }[];
  outcomes: string[];
}

function techEnglishLevels(locale: 'ar' | 'en'): TechEnglishLevel[] {
  const ar = locale === 'ar';
  return [
    {
      title: ar ? 'المستوى الأول — البداية في الإنجليزية التقنية' : 'Level 1 — Tech English Starter',
      goal: ar
        ? 'الهدف العام: بناء أساس لغوي بسيط يمكّن الطالب من الفهم والتحدث في مواقف يومية وتقنية بسيطة.'
        : 'General goal: build a simple linguistic foundation enabling the student to understand and speak in simple daily and technical situations.',
      axes: ar
        ? [
            { icon: 'speak', label: 'Speaking', text: 'تقديم النفس، الهوايات، وصف الأشياء، طرح الأسئلة.' },
            { icon: 'listen', label: 'Listening', text: 'محادثات بسيطة، كلمات أساسية، تدريب النطق.' },
            { icon: 'read', label: 'Reading', text: 'كلمات وجمل قصيرة تقنية.' },
            { icon: 'write', label: 'Writing', text: 'جمل بسيطة صحيحة.' },
            { icon: 'vocab', label: 'المفردات التقنية', text: 'أساسيات التكنولوجيا، مكونات الكمبيوتر، الإنترنت، التطبيقات، الأجهزة.' },
            { icon: 'flag', label: 'المشروع', text: 'تقديم وصفي قصير عن جهاز أو تطبيق.' },
          ]
        : [
            { icon: 'speak', label: 'Speaking', text: 'Self-introduction, hobbies, describing things, asking and answering.' },
            { icon: 'listen', label: 'Listening', text: 'Simple conversations, key words, pronunciation training.' },
            { icon: 'read', label: 'Reading', text: 'Short technical words and sentences.' },
            { icon: 'write', label: 'Writing', text: 'Simple correct sentences.' },
            { icon: 'vocab', label: 'Technical vocabulary', text: 'Technology basics, computer components, internet, applications, devices.' },
            { icon: 'flag', label: 'Project', text: 'A short descriptive presentation of a device or app.' },
          ],
      outcomes: ar
        ? ['يقدم نفسه بثقة', 'يفهم محادثات قصيرة', 'يستخدم مفردات تقنية أساسية', 'يتعامل مع واجهات البرامج بالإنجليزية', 'يبني جملة بسيطة للتواصل']
        : ['Introduces himself with confidence', 'Understands short conversations', 'Uses basic technical vocabulary', 'Handles software interfaces in English', 'Builds simple sentences for communication'],
    },
    {
      title: ar ? 'المستوى الثاني — المستكشف التقني' : 'Level 2 — Tech Explorer',
      goal: ar
        ? 'الهدف العام: نقل الطالب من فهم الكلمات إلى التواصل الحقيقي في مواقف يومية وتقنية.'
        : 'General goal: move the student from understanding words to real communication in daily and technical situations.',
      axes: ar
        ? [
            { icon: 'speak', label: 'Speaking', text: 'التعبير عن الرأي، شرح فكرة، وصف مشكلة، طلب المساعدة.' },
            { icon: 'listen', label: 'Listening', text: 'فيديوهات قصيرة ومقاطع تقنية مبسطة.' },
            { icon: 'read', label: 'Reading', text: 'نصوص قصيرة عن التكنولوجيا.' },
            { icon: 'write', label: 'Writing', text: 'جمل وفقرات قصيرة.' },
            { icon: 'vocab', label: 'المفردات التقنية', text: 'البرمجة، الذكاء الاصطناعي، الروبوتات، العالم الرقمي.' },
            { icon: 'flag', label: 'المشروع', text: 'عرض تقديمي قصير لفكرة مشروع تقني.' },
          ]
        : [
            { icon: 'speak', label: 'Speaking', text: 'Expressing opinion, explaining an idea, describing a problem, asking for help.' },
            { icon: 'listen', label: 'Listening', text: 'Short videos and simplified technical clips.' },
            { icon: 'read', label: 'Reading', text: 'Short texts about technology.' },
            { icon: 'write', label: 'Writing', text: 'Short sentences and paragraphs.' },
            { icon: 'vocab', label: 'Technical vocabulary', text: 'Programming, AI, robotics, the digital world.' },
            { icon: 'flag', label: 'Project', text: 'A short English presentation of a technical project idea.' },
          ],
      outcomes: ar
        ? ['يتحدث في مواقف يومية بثقة أكبر', 'يشرح فكرة تقنية بسيطة', 'يفهم محتوى تقني مبسطًا', 'يزيد من ثقته أثناء الكلام']
        : ['Speaks in daily situations with more confidence', 'Explains a simple technical idea', 'Understands simplified technical content', 'Builds confidence while speaking'],
    },
    {
      title: ar ? 'المستوى الثالث — المتواصل التقني' : 'Level 3 — Future Tech Communicator',
      goal: ar
        ? 'الهدف العام: استخدام الإنجليزية للتعلم والتعاون داخل بيئة تقنية.'
        : 'General goal: use English to learn and collaborate within a technical environment.',
      axes: ar
        ? [
            { icon: 'speak', label: 'Speaking', text: 'عروض، مناقشات، تواصل داخل فريق.' },
            { icon: 'listen', label: 'Listening', text: 'محاضرات ومقاطع تعليمية تقنية.' },
            { icon: 'read', label: 'Reading', text: 'نصوص تعليمية ومقالات تقنية.' },
            { icon: 'write', label: 'Writing', text: 'وصف مشروع، أفكار، رسائل بسيطة.' },
            { icon: 'vocab', label: 'المفردات التقنية', text: 'الذكاء الاصطناعي، الأمن السيبراني، تطوير الويب، وظائف المستقبل.' },
            { icon: 'flag', label: 'المشروع', text: 'عرض تقديمي جماعي لمشروع تقني.' },
          ]
        : [
            { icon: 'speak', label: 'Speaking', text: 'Presentations, discussions, team communication.' },
            { icon: 'listen', label: 'Listening', text: 'Lectures and simplified technical educational clips.' },
            { icon: 'read', label: 'Reading', text: 'Educational texts and simplified technical articles.' },
            { icon: 'write', label: 'Writing', text: 'Project description, ideas, simple messages.' },
            { icon: 'vocab', label: 'Technical vocabulary', text: 'AI, cybersecurity, web development, future jobs.' },
            { icon: 'flag', label: 'Project', text: 'A group English presentation of a technical project.' },
          ],
      outcomes: ar
        ? ['يتحدث بطلاقة أفضل', 'يشرح مشاريع تقنية', 'يفهم المحتوى التعليمي الإنجليزي', 'يشارك في نقاشات بسيطة']
        : ['Speaks with better fluency', 'Explains technical projects', 'Understands English educational content', 'Joins simple discussions'],
    },
    {
      title: ar ? 'المستوى الرابع — المحترف التقني' : 'Level 4 — Tech Professional',
      goal: ar
        ? 'الهدف العام: تجهيز الطالب لاستخدام الإنجليزية في الدراسة والمستقبل التقني والمهني.'
        : 'General goal: prepare the student to use English in study and the technical/professional future.',
      axes: ar
        ? [
            { icon: 'speak', label: 'Speaking', text: 'عروض، مناقشات حل مشكلات، مناظرات.' },
            { icon: 'listen', label: 'Listening', text: 'محاضرات، مقابلات، محتوى تقني متقدم.' },
            { icon: 'read', label: 'Reading', text: 'مقالات تقنية، أدوات الذكاء الاصطناعي.' },
            { icon: 'write', label: 'Writing', text: 'سيرة ذاتية، رسائل بريد، شرح أفكار ومشاريع.' },
            { icon: 'briefcase', label: 'الإنجليزية المهنية', text: 'مهارات المقابلات، البريد الإلكتروني، السيرة الذاتية.' },
            { icon: 'flag', label: 'المشروع النهائي', text: 'عرض تقني متكامل (فكرة + مشروع + شرح).' },
          ]
        : [
            { icon: 'speak', label: 'Speaking', text: 'Presentations, problem-solving discussions, debates.' },
            { icon: 'listen', label: 'Listening', text: 'Lectures, interviews, advanced technical content.' },
            { icon: 'read', label: 'Reading', text: 'Technical articles, AI tools.' },
            { icon: 'write', label: 'Writing', text: 'Simple CV, emails, explaining ideas and projects.' },
            { icon: 'briefcase', label: 'Professional English', text: 'Interview skills, email communication, CV writing.' },
            { icon: 'flag', label: 'Final project', text: 'An integrated technical presentation (idea + project + explanation).' },
          ],
      outcomes: ar
        ? ['يتحدث بثقة في سياقات مهنية', 'يتعلم من مصادر تقنية أجنبية', 'يفهم مصطلحات البرمجة والذكاء الاصطناعي', 'يقدم أفكاره ومشاريعه بالإنجليزية', 'يمتلك أساسًا قويًا للمستقبل التقني']
        : ['Speaks with confidence in professional contexts', 'Learns from foreign technical sources', 'Understands programming and AI terminology', 'Presents ideas and projects in English', 'Holds a strong foundation for the technical future'],
    },
  ];
}

function TechEnglishTimeline({ locale, levels }: { locale: 'ar' | 'en'; levels: TechEnglishLevel[] }) {
  const isAr = locale === 'ar';
  const [index, setIndex] = useState(0);
  const active = levels[index];
  const cefr = ['A1', 'A2', 'B1', 'B2'];
  const fillPct = levels.length > 1 ? (index / (levels.length - 1)) * 100 : 100;
  const shortName = (title: string) => title.split(' — ').slice(1).join(' — ') || title;
  return (
    <section className="section wrap" aria-label={isAr ? 'خريطة الرحلة' : 'Journey map'}>
      <div className="te-tl">
        <div className="te-tl-rail" aria-hidden="true">
          <span className="te-tl-fill" style={{ width: `${fillPct}%` }} />
        </div>
        <div className="te-tl-stations">
          {levels.map((level, i) => (
            <button
              key={level.title}
              type="button"
              className={`te-tl-station${i === index ? ' is-active' : ''}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              <span className="te-tl-dot" aria-hidden="true" />
              <span className="te-tl-num">0{i + 1}</span>
              <span className="te-tl-name">{shortName(level.title)}</span>
              <span className="te-tl-cefr">{cefr[i]}</span>
            </button>
          ))}
        </div>
        <div className="te-tl-panels" aria-live="polite">
          {levels.map((level, i) => (
            <article key={level.title} className={`te-tl-panel${i === index ? ' is-active' : ''}`}>
              <h3>{level.title}</h3>
              <p>{level.goal}</p>
              {/* The panel used to print the duration and the first outcomes in one
                  run of text, so it read "3 شهور يقدم نفسه بثقة" with nothing
                  between the two facts (QA finding D-04, 2026-12-21). The label is
                  the wording the Tech Makers level cards already use for the same
                  fact, and the separator is the one the outcomes already use. No
                  duration and no outcome text changes here. */}
              <p className="te-tl-meta">
                <span>{isAr ? 'مدة المستوى:' : 'Level duration:'}</span>{' '}
                <strong>{isAr ? '3 شهور' : '3 months'}</strong>{' · '}
                {level.outcomes.slice(0, 2).join(' · ')}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function TechEnglishJourney({ locale, levels }: { locale: 'ar' | 'en'; levels: TechEnglishLevel[] }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);

  // Section-level arrival reveal only; per-card reveals would fight the
  // transformed deck (cards clipped outside the track never intersect).
  useEffect(() => {
    const sticky = sectionRef.current?.querySelector<HTMLElement>('.te-pin-sticky');
    if (!sticky) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    sticky.classList.add('te-pending');
    const reveal = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('te-arrived');
        reveal.unobserve(entry.target);
      });
    }, { threshold: 0.15 });
    reveal.observe(sticky);
    return () => reveal.disconnect();
  }, []);

  // Arrow-driven deck: one full card per click. The step is the measured
  // card/viewport width so each card fills the space cleanly; sign follows direction.
  useLayoutEffect(() => {
    const measure = () => {
      const viewport = trackRef.current?.parentElement;
      const panel = trackRef.current?.querySelector<HTMLElement>('.te-journey-panel');
      setStep(viewport ? viewport.clientWidth : (panel ? panel.offsetWidth : 0));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const isAr = locale === 'ar';
  const count = levels.length;
  const offset = (isAr ? 1 : -1) * index * step;

  return (
    <section className="te-journey te-slider" ref={sectionRef} aria-label={isAr ? 'تعرّف على الرحلة' : 'Meet the journey'}>
      <div className="te-pin-sticky">
        <div className="wrap te-journey-head">
          <div>
            <h2>{isAr ? (<>أربع محطات.<br />رحلة واحدة من A1 إلى B2.</>) : (<>Four stops.<br />One journey from A1 to B2.</>)}</h2>
          </div>
          <div className="te-journey-nav">
            <button
              type="button"
              className="te-nav-btn"
              data-te-nav="prev"
              aria-label={isAr ? 'المحطة السابقة' : 'Previous stop'}
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              {isAr ? '→' : '←'}
            </button>
            <button
              type="button"
              className="te-nav-btn"
              data-te-nav="next"
              aria-label={isAr ? 'المحطة التالية' : 'Next stop'}
              disabled={index === count - 1}
              onClick={() => setIndex((i) => Math.min(count - 1, i + 1))}
            >
              {isAr ? '←' : '→'}
            </button>
          </div>
        </div>
        <div className="wrap te-journey-viewport">
          <div className="te-journey-track" ref={trackRef} style={{ transform: `translateX(${offset}px)` }}>
            {levels.map((level, index) => {
              const stageImg = [techEnglishStage1, techEnglishStage2, techEnglishStage3, techEnglishStage4][index] || techEnglishHero;
              return (
              <article className="te-journey-panel" key={level.title}>
                <div className="te-slide-text">
                  <span className="te-step-num">0{index + 1}</span>
                  <p className="te-goal">{level.goal}</p>
                  <ul className="te-axes">
                    {level.axes.map((axis) => (
                      <li key={axis.label}>
                        <TeIcon name={axis.icon} />
                        <div>
                          <strong>{axis.label}</strong>
                          <span>{axis.text}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="te-slide-visual">
                  <img src={stageImg} alt={isAr ? 'طلاب يتعلمون الإنجليزية التقنية في TKA Egypt' : 'Students learning technical English at TKA Egypt'} loading="lazy" />
                  <ul className="te-outcomes">
                    {level.outcomes.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function TechEnglishContent({ locale, href }: { locale: 'ar' | 'en'; href: (to: string) => string }) {
  const isAr = locale === 'ar';
  const levels = techEnglishLevels(locale);
  const facts = isAr
    ? [['12 شهرًا', 'مدة البرنامج'], ['4 مستويات', 'من A1 إلى B2'], ['3 شهور', 'لكل مستوى']]
    : [['12 months', 'Program length'], ['4 levels', 'A1 to B2'], ['3 months', 'Per level']];
  const assessment = isAr
    ? [['تقييم القبول', 'تقييم مبدئي لتحديد المستوى اللغوي المناسب.'], ['تقييم داخل المستوى', 'متابعة مستمرة عبر الأنشطة والمشروعات.'], ['تقييم نهاية المستوى', 'اختبار ومشروع لتحديد جاهزية الطالب للانتقال.'], ['شروط الانتقال', 'اجتياز تقييم نهاية المستوى والالتزام بالحضور.']]
    : [['Admission assessment', 'An initial assessment to determine the appropriate level.'], ['In-level assessment', 'Continuous follow-up through activities and projects.'], ['End-of-level assessment', 'A test and a project to confirm readiness to progress.'], ['Progression conditions', 'Passing the end-of-level assessment and attendance commitment.']];
  const finalOutcomes = isAr
    ? ['التحدث بثقة في المواقف اليومية والتقنية', 'التعلم من مصادر تقنية أجنبية', 'فهم مصطلحات البرمجة والذكاء الاصطناعي', 'تقديم أفكاره ومشاريعه بالإنجليزية', 'امتلاك أساس لغوي وتقني قوي للمستقبل']
    : ['Speak with confidence in daily and technical situations', 'Learn from foreign technical sources', 'Understand programming and AI terminology', 'Present ideas and projects in English', 'Hold a strong linguistic and technical foundation for the future'];
  return (
    <div className="te-page">
      <section className="section wrap">
        <h2>{isAr ? (<>برنامج لغوي متخصص<br />يجسر بين الإنجليزية والتكنولوجيا.</>) : (<>A specialized language program<br />bridging English and technology.</>)}</h2>
        <p className="intro-copy">
          {isAr
            ? 'Tech English Journey هو برنامج لغوي متخصص يجمع بين تعلم اللغة الإنجليزية والتأهيل التقني، ويصمم ليمنح الطالب أساسًا لغويًا قويًا موظفًا في مجال التكنولوجيا والبرمجة والذكاء الاصطناعي. ينتقل الطالب خلال البرنامج من مستوى A1 إلى B2 وفق الإطار الأوروبي المرجعي للغات (CEFR).'
            : 'Tech English Journey is a specialized language program combining English learning with technical qualification, designed to give the student a strong linguistic foundation applied in technology, programming, and artificial intelligence. The student progresses from A1 to B2 per the CEFR framework.'}
        </p>
        <p className="intro-copy">
          {isAr
            ? `الفئة المستهدفة: الطلاب والشباب المهتمون بالتكنولوجيا والراغبون في تطوير إنجليزية تقنية تؤهلهم للدراسة والمشروعات وسوق العمل المستقبلي. الفئة العمرية: من ${MIN_AGE} إلى ${MAX_AGE} سنة. المتطلب المسبق: يخضع المتقدم لتقييم مبدئي لتحديد مستواه اللغوي، ويُحدد المستوى المناسب للالتحاق بناءً على نتيجة التقييم.`
            : `Target audience: students and youth interested in technology who wish to develop technical English qualifying them for study, projects, and the future job market. Age band: ${MIN_AGE} to ${MAX_AGE}. Prerequisite: the applicant undergoes an initial assessment to determine their linguistic level, and the appropriate level is set based on the result.`}
        </p>
        <div className="te-facts">
          {facts.map(([value, label]) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <Link className="inline-link" to={href('/programs')}>
          {isAr ? 'العودة إلى البرامج' : 'Back to programs'} <span aria-hidden="true">→</span>
        </Link>
      </section>

      <TechEnglishTimeline locale={locale} levels={levels} />

      <TechEnglishJourney locale={locale} levels={levels} />

      <section className="section wrap">
        <h2 className="te-list-heading">{isAr ? 'بنهاية الرحلة يكون الطالب قادرًا على…' : 'By the end of the journey the student can…'}</h2>
        <ul className="te-outcomes">
          {finalOutcomes.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section className="section te-alt">
        <div className="wrap">
          <h2>{isAr ? (<>تقييم واضح<br />وانتقال مدروس.</>) : (<>Clear assessment<br />and considered progression.</>)}</h2>
          <div className="te-grid">
            {assessment.map(([title, text]) => (
              <article key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <EndOfLevelBox programId="tech-english" locale={locale} />

      <ProgramFaq programId="tech-english" locale={locale} />

      <section className="section callout">
        <div className="wrap callout-inner">
          <h2>{isAr ? 'جاهز لتبدأ رحلة Tech English Journey؟' : 'Ready to start the Tech English Journey?'}</h2>
          <p>{isAr ? 'ابدأ بتسجيلك وسنحدد مستواك اللغوي من خلال تقييم مبدئي.' : 'Start your registration and we will determine your language level through an initial assessment.'}</p>
          {/* Owner instruction 2026-12-19: the two entry points sit side by side
              as one horizontal group, and only drop to a vertical stack when the
              viewport truly cannot hold both labels without squeezing them. */}
          <div className="callout-actions">
            <Link className="button button-light" to={href('/admissions?program=tech-english')}>
              {isAr ? 'سجّل دلوقتي' : 'Start registration'} <span aria-hidden="true">→</span>
            </Link>
            {/* Owner-approved 2026-12-18: the free placement test is the front door
                to Tech English, so it sits beside registration on the page that
                already promises an initial assessment. */}
            <Link className="button button-light" to={href('/placement-test')}>
              {isAr ? 'اختبار تحديد المستوى (مجاني)' : 'Free placement test'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Tech Makers age tracks on the home page (P1 item 5, owner-approved 2026-12-16).
 *
 * The three tracks and their age bands are the ones the programme page already
 * publishes (TECH_MAKERS_TRACKS), and the level line is the same structure that
 * page shows. Nothing new is claimed here; the cards only put the entry points
 * where a visitor lands.
 */
export function TechMakersTracksSection({ locale, href }: { locale: 'ar' | 'en'; href: (to: string) => string }) {
  const isAr = locale === 'ar';
  const tracks = ['explorers', 'builders', 'innovators'] as const;
  return (
    <section className="section program-section">
      <div className="wrap section-heading">
        <div>
          <h2>{isAr ? 'ثلاث مسارات حسب السن.' : 'Three tracks, by age.'}</h2>
          <p className="intro-copy">
            {isAr
              ? 'داخل كل مسار أربعة مستويات: Scratch مع Canva، ثم App Inventor مع الذكاء الاصطناعي، ثم Python، ثم Web مع AI Agents وأمن المعلومات.'
              : 'Every track has four levels: Scratch with Canva, then App Inventor with AI, then Python, then Web with AI Agents and information security.'}
          </p>
        </div>
      </div>
      <div className="program-grid wrap">
        {tracks.map((track) => {
          const info = TECH_MAKERS_TRACKS[track];
          return (
            <article className="program-card" key={track}>
              <span className="program-mark" aria-hidden="true">
                {track.slice(0, 2).toUpperCase()}
              </span>
              <h3>{info.title[locale]}</h3>
              <Link className="inline-link" to={href('/tech-makers')}>
                {isAr ? 'خريطة المسار' : 'Track roadmap'} <span aria-hidden="true">→</span>
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/**
 * End of the level (P1 item 7, owner-approved 2026-12-16).
 *
 * What the student comes out with at the end of a level, tied to the evaluation
 * and the graduation project. Every line repeats a rule the programme page
 * already states; nothing new is promised and no outcome is invented.
 */
const END_OF_LEVEL: Record<string, Record<'ar' | 'en', { title: string; copy: string }>> = {
  'tech-makers': {
    ar: {
      title: 'بنهاية كل مستوى',
      copy: 'الطالب بيتقيّم على المستوى، وبيقدّم مشروع تخرج، وولي الأمر بيوصله تقرير تقييم. الانتقال للمستوى اللي بعده بالتقييم ومشروع التخرج، لا بالمدة، والمستوى ممكن يمتد لحد الاستيعاب الكامل.',
    },
    en: {
      title: 'At the end of every level',
      copy: 'The student is assessed on the level, delivers a graduation project, and the guardian receives an evaluation report. Moving to the next level is by evaluation and the graduation project, not by duration, and a level may extend until full absorption.',
    },
  },
  'techno-math': {
    ar: {
      title: 'بنهاية كل مستوى',
      copy: 'الطالب بيتقيّم على أهداف المستوى ومخرجاته، وبعد التقييم بينتقل للمستوى اللي بعده: من العداد للتخيل الذهني، ثم للسرعة الذهنية، ثم للاحتراف الذهني.',
    },
    en: {
      title: 'At the end of every level',
      copy: 'The student is assessed against the level’s goals and outcomes, and moves to the next level after that assessment: from the abacus to mental imagery, then to mental speed, then to mental mastery.',
    },
  },
  'tech-english': {
    ar: {
      title: 'بنهاية كل مستوى',
      copy: 'تقييم نهاية المستوى باختبار ومشروع بيحدد جاهزية الطالب للانتقال، والانتقال مشروط باجتيازه والالتزام بالحضور.',
    },
    en: {
      title: 'At the end of every level',
      copy: 'An end-of-level test and project confirm the student’s readiness to progress, and moving up depends on passing it and keeping to attendance.',
    },
  },
};

export function EndOfLevelBox({ programId, locale }: { programId: string; locale: 'ar' | 'en' }) {
  const entry = END_OF_LEVEL[programId];
  if (!entry) return null;
  const isAr = locale === 'ar';
  return (
    <section className="section wrap">
      <h2>{entry[locale].title}</h2>
      <p className="notice">{entry[locale].copy}</p>
    </section>
  );
}

/**
 * Accreditations and external proof (P1 item 11, owner-approved 2026-12-16).
 *
 * The owner's own statement about his own accreditations, published as he
 * stated it: no entity names, no logos, nothing added. Each line is one of the
 * three parts he named.
 *
 * Owner decision 2026-12-17: the word "documented" (وموثقة / documented) is
 * removed from the line and from the section heading until the owner records
 * the source himself. Later the same day the owner also removed the
 * republic-seal claim from the line, in both languages, with nothing put in its
 * place. The section heading is untouched by that second decision and still
 * reads "اعتماد وتعاون.".
 *
 * Note: this section is exported but not rendered by any route today, so the
 * change keeps the source honest for whenever it is wired, and changes nothing
 * a visitor sees.
 */
const ACCREDITATIONS: Record<'ar' | 'en', string[]> = {
  ar: [
    'اعتماد بالرقم القومي المصري (أطفال/شباب/أفراد)؛ برامج الشركات والحكومات؛ منح النقابات/الخاصة حسب العقد.',
  ],
  en: [
    'Accreditation by Egyptian national ID (children/youth/individuals); corporate and government programmes; syndicate/private grants according to the contract.',
  ],
};

export function AccreditationsSection({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section wrap">
      <h2>{isAr ? 'اعتماد وتعاون.' : 'Accreditation and collaboration.'}</h2>
      <div
        className="about-values"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}
      >
        {ACCREDITATIONS[locale].map((item) => (
          <article key={item}>
            <h3>{item}</h3>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * The facts band (P1 item 4, owner-approved 2026-12-16).
 *
 * Four facts, and the exact wording the owner approved. Nothing else belongs
 * here: no student counts, no certificate counts, no satisfaction figures, no
 * testimonials. The grid reuses .about-values, so the band is built from the
 * site's own article-with-rule shape.
 */
const ACADEMY_FACTS: Record<'ar' | 'en', string[]> = {
  ar: [
    'تأسست TKA-Egypt في ديسمبر 2015، ورُخّصت في 17 يناير 2016',
    'أونلاين في مصر والسعودية والأردن والكويت',
    '4 مستويات × 3 شهور',
    'تقارير تقييم مستمرة لولي الأمر',
  ],
  en: [
    'TKA-Egypt was founded in December 2015 and licensed on 17 January 2016',
    'Online in Egypt, Saudi Arabia, Jordan and Kuwait',
    '4 levels × 3 months',
    'Continuous evaluation reports for the guardian',
  ],
};

/**
 * Follow-up and evaluation, and the parents' questions (owner-approved
 * 2026-12-18, relayed on the academy line: «موافق علي صياغه الرئيسيه والبرامج»).
 *
 * The owner's wording is reproduced verbatim in both locales: nothing added,
 * nothing reworded, no claim beyond it. The two section headings repeat the
 * owner's own labels for these two blocks. Markup uses the site's existing
 * classes only, so no new component enters the design system.
 */
const HOME_FOLLOW_UP: Record<'ar' | 'en', string> = {
  ar:
    'في TKA-Egypt إحنا آخر حاجة بنفكر فيها الشهادة. الطالب بيتنقل من مستوى لمستوى لما يستوعب فعلًا ويعدّي التقييم ومشروع التخرج، والمستوى ممكن يمتد عن مدته لحد ما ده يتحقق. المتابعة مستمرة: التزام وحضور، مهام، اختبار، ومشروع — ولن يحصل طالب على شهادة دون إتمام الاختبارات والتقييمات المطلوبة.',
  en:
    'At TKA-Egypt, the certificate is the last thing we think about. A student moves from one level to the next only when they have truly absorbed the material and passed the evaluation and the graduation project, and a level may run longer than its set duration until that happens. Follow-up is continuous: commitment and attendance, assignments, a test, and a project — and no student receives a certificate without completing the required tests and evaluations.',
};

const HOME_FAQ: Record<'ar' | 'en', { q: string; a: string }[]> = {
  ar: [
    { q: 'ابني يبدأ من أي مستوى؟', a: 'بتقييم مبدئي يحدد مستواه، وبعدها يكمل السلم كامل: Scratch وCanva، ثم App Inventor والذكاء الاصطناعي، ثم Python، ثم الويب ووكلاء الذكاء الاصطناعي وأمن المعلومات.' },
    { q: 'مدة المستوى؟', a: '3 شهور، ساعتين أسبوعيًا، قابلة للامتداد لحد الاستيعاب واجتياز التقييم والمشروع.' },
    { q: 'الدراسة أونلاين؟', a: 'أيوه، في مصر والسعودية والأردن والكويت.' },
    { q: 'الشهادة إمتى؟', a: 'بعد إتمام الاختبارات والتقييمات والمشروع، مش بمجرد الحضور.' },
    { q: 'أبدأ إزاي؟', a: 'كلمنا واتساب وهنرتب التقييم المبدئي وكل التفاصيل.' },
  ],
  en: [
    { q: 'Which level does my child start at?', a: 'An initial assessment determines their level, then they continue through the full ladder: Scratch and Canva, then App Inventor and AI, then Python, then the web, AI agents, and information security.' },
    { q: 'How long is a level?', a: '3 months, two hours a week, extendable until the material is absorbed and the evaluation and project are passed.' },
    { q: 'Is it online?', a: 'Yes, in Egypt, Saudi Arabia, Jordan, and Kuwait.' },
    { q: 'When is the certificate issued?', a: 'After completing the tests, evaluations, and project — not for attendance alone.' },
    { q: 'How do I start?', a: 'Message us on WhatsApp and we will arrange the initial assessment and all the details.' },
  ],
};

export function FollowUpEvaluationSection({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section wrap" id="follow-up">
      <h2>{isAr ? 'المتابعة والتقييم.' : 'Follow-up and evaluation.'}</h2>
      <p className="intro-copy">{HOME_FOLLOW_UP[locale]}</p>
    </section>
  );
}

export function HomeFaqSection({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section wrap" id="faq">
      <h2>{isAr ? 'الأسئلة الشائعة.' : 'Frequently asked questions.'}</h2>
      <div
        className="about-values"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}
      >
        {HOME_FAQ[locale].map((item) => (
          <article key={item.q}>
            <h3>{item.q}</h3>
            <p>{item.a}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function AcademyFactsBand({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section program-section">
      <div className="wrap section-heading">
        <div>
          <h2>{isAr ? 'أربع حقائق عن الأكاديمية.' : 'Four facts about the academy.'}</h2>
        </div>
      </div>
      <div
        className="about-values wrap"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}
      >
        {ACADEMY_FACTS[locale].map((fact) => (
          <article key={fact}>
            <h3>{fact}</h3>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * What happens after registering (P1 item 6, owner-approved 2026-12-16).
 *
 * The four steps are the owner's own wording, in his order. No fees, no
 * promises, no dates: the academy's process as he describes it.
 */
const AFTER_REGISTRATION: Record<'ar' | 'en', string[]> = {
  ar: [
    'تسجيل البيانات واختيار المسار',
    'محاضرة أو تقييم مبدئي لتحديد المستوى والملاءمة',
    'اعتماد الأكاديمية وتحديد المجموعة والمواعيد',
    'الدراسة مستوى بمستوى مع تقارير لولي الأمر، والانتقال بالتقييم ومشروع التخرج ثم الشهادة',
  ],
  en: [
    'Register the details and choose the track',
    'An introductory session or an initial assessment to set the level and the fit',
    'Academy approval, then the group and the schedule',
    'Study level by level with guardian reports, progressing by evaluation and the graduation project, then the certificate',
  ],
};

export function AfterRegistrationSteps({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section wrap">
      <h2>{isAr ? 'اللي بيحصل بعد ما تسجّل.' : 'What happens after you register.'}</h2>
      {/* Owner decision 2026-12-21 (D-11): the steps stay on the page while the
          intake is closed, with one line above them saying when they begin. The
          Arabic line is the owner's own wording; the English is its translation. */}
      <p className="intro-copy">
        {isAr ? 'الخطوات دي بتبدأ لما التسجيل يفتح.' : 'These steps start when registration opens.'}
      </p>
      <div
        className="about-values"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}
      >
        {AFTER_REGISTRATION[locale].map((step, index) => (
          <article key={step}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <h3>{step}</h3>
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * Contact channels block (owner directive 2026-12-16).
 *
 * Plain links on the site's existing classes - the section heading,
 * the intro copy and the inline link row — so nothing new enters the design
 * system. The destinations come from src/lib/contactChannels.ts and are the
 * owner's own published number and page; no other copy is invented here.
 */
export function ContactChannelsSection({ locale }: { locale: 'ar' | 'en' }) {
  const isAr = locale === 'ar';
  return (
    <section className="section wrap">
      <h2>{isAr ? 'عندك سؤال؟ كلّمنا.' : 'Have a question? Talk to us.'}</h2>
      <p className="intro-copy">
        {isAr
          ? 'يمكنك التواصل مع الأكاديمية على واتساب، أو متابعة صفحتنا على فيسبوك.'
          : 'You can reach the academy on WhatsApp, or follow our page on Facebook.'}
      </p>
    </section>
  );
}

export function ProgramDetailPage({ programId }: { programId: string }) {
  const { locale, href } = useLocale();
  const program = programs.find((p) => p.id === programId) || programs[0];
  const isTechMakers = program.id === 'tech-makers';
  const isTechEnglish = program.id === 'tech-english';
  const isTechnoMath = program.id === 'techno-math';
  const isDigitalization = program.id === 'digitalization';
  const heroImage = isTechEnglish ? techEnglishHero : heroTka;

  useEffect(() => {
    document.title = `${program.title[locale]} | TKA Egypt`;
  }, [program, locale]);

  return (
    <>
      <Hero
        className="hero-program"
        image={heroImage}
        title={
          isTechEnglish
            ? locale === 'ar'
              ? 'رحلة الإنجليزية التقنية (Tech English Journey)'
              : program.title[locale]
            : isTechnoMath
              ? locale === 'ar'
                ? 'برنامج الحساب الذهني – تكنو ماث'
                : 'Mental Arithmetic Program – Techno Math'
              : isDigitalization
                ? locale === 'ar'
                  ? 'برنامج التحول الرقمي والذكاء الاصطناعي'
                  : 'Digitalization & Artificial Intelligence Program'
                : program.title[locale]
        }
        copy={
          isDigitalization
            ? locale === 'ar'
              ? 'مسار تدريبي عملي من ثلاثة مستويات — 108 ساعة على 9 أشهر، بمشروع تخرّج في كل مستوى.'
              : 'A practical three-level training path — 108 hours over 9 months, with a graduation project in every level.'
            : isTechnoMath
            ? locale === 'ar'
              ? 'برنامج تدريبي ممتد لمدة عام كامل — 4 مستويات، 3 شهور لكل مستوى.'
              : 'A full-year training program — 4 levels, 3 months each.'
            : isTechMakers
            ? locale === 'ar'
              ? 'نبني جيلًا يفهم التكنولوجيا، ويفكّر منطقيًا، ويستخدم الذكاء الاصطناعي بوعي وإبداع.'
              : 'We build a generation that understands technology, thinks logically, and uses AI with awareness and creativity.'
            : isTechEnglish
              ? locale === 'ar'
                ? 'English for Future Technology — برنامج متكامل لبناء الإنجليزية التقنية: 12 شهرًا / 4 مستويات / 3 شهور لكل مستوى.'
                : 'English for Future Technology — an integrated program to build technical English: 12 months / 4 levels / 3 months per level.'
              : program.summary[locale]
        }
        action={{
          href: href(`/admissions?program=${program.id}`),
          label: locale === 'ar' ? 'بدء التسجيل' : 'Start registration',
        }}
      />

      {isDigitalization ? (
        <DigitalizationContent locale={locale} href={href} />
      ) : isTechnoMath ? (
        <TechnoMathContent locale={locale} href={href} />
      ) : isTechMakers ? (
        <TechMakersContent locale={locale} href={href} />
      ) : isTechEnglish ? (
        <TechEnglishContent locale={locale} href={href} />
      ) : (
        <section className="section wrap program-detail">
          <div>
            <h2>{locale === 'ar' ? 'التعلم من خلال الممارسة العملية.' : 'Learning through practice.'}</h2>
            <p className="intro-copy">
              {locale === 'ar'
                ? `يقدم هذا المسار برنامج ${program.title[locale]} وفق منهج تفاعلي حديث. ستُنشر تفاصيل المحتوى والجدول الزمني ومتطلبات الالتحاق عند اعتمادها رسميًا.`
                : `This page introduces the ${program.title[locale]} pathway. Course content, eligibility, schedules, and other details will be published here when approved by TKA Egypt.`}
            </p>
            <Link className="inline-link" to={href('/programs')}>
              {locale === 'ar' ? 'العودة إلى البرامج' : 'Back to programs'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      )}

      <ContactChannelsSection locale={locale} />
    </>
  );
}

interface LiveCourseOption {
  id: string;
  slug: string;
  title: string;
  min_age: number | null;
  max_age: number | null;
  mode: 'approval_required' | 'free';
}

type AdmissionNotice = { kind: 'success' | 'error'; message: string } | null;

// Humanize common server errors into plain Arabic guidance instead of raw English strings.
function humanizeAdmissionError(error: { message?: string } | null | undefined): { ar: string; en: string } {
  const raw = error && typeof error.message === 'string' ? error.message : '';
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
    ar: 'تعذّر إرسال طلب الالتحاق، ولم تُسجَّل أي بيانات. بياناتك لا تزال في الصفحة؛ أعد المحاولة أو تواصل معنا على واتساب الأكاديمية.',
    en: 'The application could not be submitted, so nothing was recorded. Your details are still on the page; retry or contact the academy on WhatsApp.',
  };
}

// Admission form field set (per the discussion document, 01-product-brief.md).
// NOTE: sensitive PII is collected for UI completeness but is intentionally NOT
// written to the admissions register yet — the encrypted transmission path
// (Edge Function + applicant_data_ciphertext) is a separate work order.
// The submit handler records only the sanctioned columns (kind, course_id,
// applicant_user_id, submitted_by).
const COUNTRIES: { value: string; ar: string; en: string }[] = [
  { value: 'EG', ar: 'جمهورية مصر العربية', en: 'Egypt' },
  { value: 'SA', ar: 'المملكة العربية السعودية', en: 'Saudi Arabia' },
  { value: 'AE', ar: 'الإمارات العربية المتحدة', en: 'United Arab Emirates' },
  { value: 'KW', ar: 'الكويت', en: 'Kuwait' },
  { value: 'QA', ar: 'قطر', en: 'Qatar' },
  { value: 'BH', ar: 'البحرين', en: 'Bahrain' },
  { value: 'OM', ar: 'عُمان', en: 'Oman' },
  { value: 'JO', ar: 'الأردن', en: 'Jordan' },
  { value: 'LB', ar: 'لبنان', en: 'Lebanon' },
  { value: 'SY', ar: 'سوريا', en: 'Syria' },
  { value: 'PS', ar: 'فلسطين', en: 'Palestine' },
  { value: 'LY', ar: 'ليبيا', en: 'Libya' },
  { value: 'TN', ar: 'تونس', en: 'Tunisia' },
  { value: 'DZ', ar: 'الجزائر', en: 'Algeria' },
  { value: 'MA', ar: 'المغرب', en: 'Morocco' },
  { value: 'SD', ar: 'السودان', en: 'Sudan' },
  { value: 'YE', ar: 'اليمن', en: 'Yemen' },
  { value: 'OTHER', ar: 'دولة أخرى', en: 'Other country' },
];

// Admission validation rules (owner-directed, Nov 05, 2026).
// Age bounds come from the selected programme (`courses.min_age`/`max_age`),
// not from a global constant; the rest of the rules are fixed here and mirrored
// in the retired static renderer.
const NAME_PATTERN = /^[A-Za-z\s'-]+$/;
// Egyptian mobile (010/011/012/015) or landline, optional +20 / 0020 / 0 prefix.
const PHONE_PATTERN = /^(?:\+?20|0020|0)?(?:1[0125][0-9]{8}|[2-9][0-9]{7,8})$/;

/**
 * How a person writes a number down is not part of the number. Spaces, hyphens,
 * brackets and dots are removed before the rule is applied, because the
 * registration function already does exactly that with `digits(...)`: the page was
 * refusing numbers the server would have accepted, and the placement test form
 * accepts them too, so the two forms disagreed (defect D2).
 */
function normalisePhone(value: string): string {
  return value.replace(/[\s\-().]/g, '');
}

function computeAgeFromIso(iso: string): number | null {
  if (!iso) return null;
  const dob = new Date(iso);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const beforeBirthday =
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function isoYearsAgo(years: number): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  return date.toISOString().slice(0, 10);
}

/**
 * The age phrase for a programme, or null when it carries no age band.
 *
 * A null band means the programme makes no age claim at all (Tech English,
 * owner directive 2026-12-16). It must never fall back to "all ages", which is
 * a claim in its own right: the owner has not confirmed any band, so the
 * interface says nothing about age instead of inventing one.
 */
function ageBandPhrase(course: LiveCourseOption | null, locale: 'ar' | 'en'): string | null {
  if (!course) return null;
  const min = course.min_age;
  const max = course.max_age;
  if (min === null && max === null) return null;
  if (min !== null && max !== null) {
    return locale === 'ar' ? `من ${min} إلى ${max} سنة` : `${min}–${max} years`;
  }
  if (min !== null) return locale === 'ar' ? `${min} سنة فأكثر` : `${min} years and above`;
  return locale === 'ar' ? `حتى ${max} سنة` : `up to ${max} years`;
}

/**
 * What the preview shows in step one when the live catalogue cannot be read.
 * Synthetic by design: these ids exist nowhere in the database, so nothing typed
 * against them can match a real course, and nothing is ever sent with them.
 *
 * The slugs are the real published course slugs, and the titles and age bands
 * are the real ones, because the programme name and the age sentence are looked
 * up by slug: a made-up slug fell back to the database title, which is Arabic,
 * so the English preview named the programme in Arabic and the age sentence
 * said "the chosen programme" instead of naming it. The rows are the five
 * published courses, not one row per programme, so the preview shows the same
 * list the live form would.
 */
const PREVIEW_COURSES: LiveCourseOption[] = [
  { id: 'preview-tech-makers-explorers', slug: 'tech-makers-explorers', title: 'Tech Makers – Explorers', min_age: 8, max_age: 10, mode: 'approval_required' },
  { id: 'preview-tech-makers-builders', slug: 'tech-makers-builders', title: 'Tech Makers – Builders', min_age: 11, max_age: 13, mode: 'approval_required' },
  { id: 'preview-tech-makers-innovators', slug: 'tech-makers-innovators', title: 'Tech Makers – Innovators', min_age: 14, max_age: 16, mode: 'approval_required' },
  { id: 'preview-techno-math', slug: 'techno-math', title: 'Techno Math', min_age: 7, max_age: 14, mode: 'approval_required' },
  { id: 'preview-tech-english', slug: 'tech-english', title: 'Tech English', min_age: 7, max_age: 18, mode: 'approval_required' },
];

export function AdmissionsPage({ preview = false }: { preview?: boolean } = {}) {
  const { locale, href } = useLocale();

  const [step, setStep] = useState<number>(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const stepPanelRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);

  // Live course catalog (the admissions row must reference a real course id).
  const [courses, setCourses] = useState<LiveCourseOption[]>([]);
  /**
   * The visitor-facing registration state.
   *
   * The catalogue cannot be read without a configured backend, so "unknown" is
   * its own honest state: the page says it cannot confirm the state and offers
   * the WhatsApp route. A visitor must never be shown an empty picker or the
   * words "no published programmes" (owner directive 2026-12-16), and the
   * registration gate itself stays closed until the owner opens it.
   */
  const [catalogueState, setCatalogueState] = useState<
    'checking' | 'ready' | 'closed' | 'unavailable'
  >('checking');
  const [notice, setNotice] = useState<AdmissionNotice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAdmissionId, setSubmittedAdmissionId] = useState<string | null>(null);
  const [birthDate, setBirthDate] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');

  // The call request is offered only while the database says the intake is open.
  // Anything other than an explicit "open" hides it, so a closed or unreachable
  // service never advertises a form that cannot save.
  const [contactRequestOpen, setContactRequestOpen] = useState(false);

  useEffect(() => {
    document.title = locale === 'ar' ? 'القبول والتسجيل | TKA Egypt' : 'Admissions | TKA Egypt';
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    readContactRequestGate().then((gate) => {
      if (!cancelled) setContactRequestOpen(gate === 'open');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      // Nothing to read the catalogue with: the page cannot know whether
      // registration is open, so it says so instead of guessing.
      setCatalogueState('unavailable');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // No client retries here: a public visitor must see the honest state
        // (the list could not be loaded) instead of waiting through the
        // library's 1s/2s/4s backoff behind a misleading empty state.
        const { data, error } = await supabase
          .from('courses')
          .select('id, slug, title, min_age, max_age, mode')
          .eq('published', true)
          .eq('mode', 'approval_required')
          .retry(false);
        if (cancelled) return;
        if (error) throw error;
        const list = ((data as LiveCourseOption[]) ?? []).filter((c) => !hiddenProgramSlugs.has(c.slug));
        setCourses(list);
        setCatalogueState(list.length > 0 ? 'ready' : 'closed');
      } catch {
        // The raw message is never rendered: a visitor gets the honest state
        // and the WhatsApp route, never a database or environment string.
        if (!cancelled) setCatalogueState('unavailable');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The admissions intake gate (owner decision 2026-12-16). The database owns
  // the answer and the same answer is enforced by the admissions-submit
  // function, so hiding the form here is a courtesy, not the lock.
  const [intake, setIntake] = useState<'checking' | 'open' | 'closed' | 'unavailable'>('checking');
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIntake('unavailable');
      return;
    }
    let cancelled = false;
    supabase
      .rpc('admissions_accepting')
      .retry(false)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setIntake('unavailable');
        else setIntake(data === true ? 'open' : 'closed');
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const closedByGate = intake === 'closed';
  // The preview is open to the administrator who reached it; the public gate is
  // untouched and still decides everything else.
  const formOpen = preview || (intake === 'open' && catalogueState === 'ready');
  const shownCourses = preview && courses.length === 0 ? PREVIEW_COURSES : courses;
  // The preview is not the public intake: it has nothing to say about whether
  // registration is open, and saying it cannot confirm the state while showing a
  // working form would only confuse the person reviewing it.
  const closedPanel =
    !preview &&
    (intake === 'closed' ||
      intake === 'unavailable' ||
      (intake === 'open' && catalogueState !== 'ready' && catalogueState !== 'checking'));

  // Preselect the programme when arriving from a programme page (?program=id),
  // matching the static renderer. The age window follows that selection.
  useEffect(() => {
    if (selectedCourseId || courses.length === 0) return;
    // Programme pages link with the static slug (e.g. ?program=digitalization);
    // accept that slug as well as a raw course id.
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('program') || '';
    // A track choice (e.g. Tech Makers Builders) resolves to its own course;
    // an unknown or hidden choice resolves to '' and the form asks normally.
    const wantedSlug = resolveRegistrationCourseSlug(fromQuery, params.get('track'));
    // A closed programme's address is closed, so a saved link that still names
    // it preselects nothing — including when the live catalogue holds a course
    // row with that id (decision memo D-02.5, 2026-12-21).
    const match = isClosedProgrammeSlug(fromQuery)
      ? undefined
      : courses.find((course) => course.id === fromQuery || course.slug === wantedSlug);
    if (match) setSelectedCourseId(match.id);
  }, [courses, selectedCourseId]);

  // The selected programme drives the age window, so the whole list stays
  // selectable and the age rule is explained on the personal-details step.
  const selectedCourse = shownCourses.find((c) => c.id === selectedCourseId) ?? null;

  // Owner directive (Nov 05, 2026): the programme comes first, because the age
  // window is now defined by the selected programme, not by a global 8–30 rule.
  // Four steps: the national ID left the public form on 2026-12-20 and is now
  // entered after approval, from the student page, beside the student photo.
  const STEPS = [
    { id: 'program', ar: 'بيانات البرنامج والتسجيل', en: 'Program & enrollment' },
    { id: 'personal', ar: 'البيانات الشخصية', en: 'Personal details' },
    { id: 'contact', ar: 'بيانات التواصل', en: 'Contact details' },
    { id: 'address', ar: 'العنوان والبريد الإلكتروني', en: 'Address & Email' },
  ];

  function focusFirstInvalid(panel: HTMLDivElement | null) {
    if (!panel) return;
    const invalid = panel.querySelector<HTMLInputElement | HTMLSelectElement>('.field-invalid, :invalid');
    if (invalid) {
      invalid.focus();
      invalid.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function panelFields(panel: HTMLDivElement | null) {
    return Array.from(
      panel?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select,textarea') ?? [],
    );
  }

  /**
   * Owner-directed field rules (Nov 05, 2026):
   * full name >= 12 characters, student age 8..30, Egyptian phone format,
   * valid email, national ID exactly 14 digits.
   * These rules are stricter than the browser defaults, so each failure gets an
   * explicit message instead of the generic "please complete" fallback.
   */
  function fieldErrorMessage(field: HTMLInputElement | HTMLSelectElement): string {
    const ar = locale === 'ar';
    const value = field.value.trim();
    const customRules = ['student-name-ar', 'student-name', 'dob', 'guardian-phone', 'whatsapp'];

    // Fields without owner-specific rules (email, address, country, program) rely on
    // the native constraint check alone — otherwise a valid value would report an error.
    if (!customRules.includes(field.name) && field.checkValidity()) return '';

    switch (field.name) {
      case 'student-name-ar':
        return arabicNameError(value, locale);
      case 'student-name': {
        if (!value) return ar ? 'الاسم الثلاثي مطلوب.' : 'Full name is required.';
        if (!NAME_PATTERN.test(value)) {
          return ar ? 'الاسم الثلاثي بالحروف الإنجليزية فقط.' : 'Full name must use English letters only.';
        }
        if (value.length < 12) {
          return ar ? 'الاسم الثلاثي لا يقل عن 12 حرفًا.' : 'Full name must be at least 12 characters.';
        }
        return '';
      }
      case 'dob': {
        if (!value) return ar ? 'تاريخ الميلاد مطلوب.' : 'Date of birth is required.';
        const age = computeAgeFromIso(value);
        if (age === null || age < 0) return ar ? 'تاريخ الميلاد غير صحيح.' : 'Date of birth is invalid.';
        if (age > 100) return ar ? 'تاريخ الميلاد غير صحيح.' : 'Date of birth is invalid.';

        const course = selectedCourse;
        if (!course) {
          // The programme step comes first, so this should be unreachable.
          return ar ? 'يرجى اختيار البرنامج أولًا.' : 'Please choose a programme first.';
        }

        const minAge = course.min_age;
        const maxAge = course.max_age;
        const belowMin = minAge !== null && age < minAge;
        const aboveMax = maxAge !== null && age > maxAge;

        if (belowMin || aboveMax) {
          // Owner-directed copy (2026-12-20): the age and the band in the
          // family's language, then what to do about it.
          return ageBandMessage({ age, minAge, maxAge, course, locale });
        }
        return '';
      }
      case 'guardian-phone':
      case 'whatsapp': {
        if (!value.trim()) return ar ? 'رقم الهاتف مطلوب.' : 'Phone number is required.';
        if (!PHONE_PATTERN.test(normalisePhone(value))) {
          return ar
            ? 'رقم هاتف غير صحيح — مثال: 01012345678 أو +201012345678.'
            : 'Invalid phone number — e.g. 01012345678 or +201012345678.';
        }
        return '';
      }
      case 'email':
        return ar ? 'البريد الإلكتروني غير صحيح.' : 'Email address is not valid.';
      case 'address':
        return ar ? 'يرجى إدخال العنوان التفصيلي.' : 'Please enter the detailed address.';
      case 'country':
        return ar ? 'يرجى اختيار الدولة.' : 'Please select a country.';
      case 'program':
        // The wizard only renders once the catalogue is readable, so this is the
        // ordinary "nothing chosen yet" message and never a catalogue error.
        return ar ? 'يرجى اختيار البرنامج الدراسي.' : 'Please choose a programme.';
      default:
        return ar ? 'قيمة غير صحيحة.' : 'Invalid value.';
    }
  }

  function validatePanel(index: number): string[] {
    const fields = panelFields(stepPanelRefs.current[index]);
    const messages: string[] = [];

    fields.forEach((field) => {
      const valid = field.checkValidity() && fieldErrorMessage(field) === '';
      field.classList.toggle('field-invalid', !valid);
      if (!valid) {
        const message = fieldErrorMessage(field);
        if (message) messages.push(message);
      }
    });

    return messages;
  }

  function nextStep() {
    const messages = validatePanel(step);
    if (messages.length > 0) {
      setStepError(messages.join('\n'));
      focusFirstInvalid(stepPanelRefs.current[step] ?? null);
      return;
    }

    setStepError(null);
    setStep((n) => Math.min(n + 1, STEPS.length - 1));
  }

  function prevStep() {
    setStepError(null);
    setStep((n) => Math.max(n - 1, 0));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    // Re-validate every step before sending: the visible step may be valid while an
    // earlier one was edited after being completed.
    for (let index = 0; index < STEPS.length; index += 1) {
      const messages = validatePanel(index);
      if (messages.length > 0) {
        setStep(index);
        setStepError(messages.join('\n'));
        focusFirstInvalid(stepPanelRefs.current[index] ?? null);
        return;
      }
    }

    const formData = new FormData(event.currentTarget);
    const courseId = String(formData.get('program') || '');

    // The preview walks the four steps and stops here. It never calls the
    // admissions function, so it cannot create an application, send a message or
    // reach the students sheet, and it never reads or changes the public gate.
    if (preview && !previewSendsApplication()) {
      setSubmittedAdmissionId(null);
      setNotice({ kind: 'success', message: previewReceipt(locale) });
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setNotice({
        kind: 'error',
        message:
          locale === 'ar'
            ? 'الخدمة غير متاحة حاليًا؛ لا يمكن تسجيل الطلب الآن. لم يُفقد أي شيء، بياناتك تبقى في النموذج، أو تواصل معنا عبر واتساب.'
            : 'The service is currently unavailable; your application cannot be recorded now. Nothing was lost — your data stays in the form, or contact us on WhatsApp.',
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
      // Every field the family typed goes to the admissions-submit function,
      // which validates it again, seals it server-side and writes the row. The
      // browser never holds the key and never writes the register directly.
      // The national ID is no longer collected here (owner decision
      // 2026-12-20): it is entered after approval, beside the photo. The two
      // enrollment choices travel with the application; the function records
      // them when the public intake lands (patch 1b).
      const payload = {
        studentName: String(formData.get('student-name') || ''),
        studentNameAr: String(formData.get('student-name-ar') || ''),
        dateOfBirth: String(formData.get('dob') || ''),
        country: String(formData.get('country') || ''),
        guardianPhone: String(formData.get('guardian-phone') || ''),
        whatsapp: String(formData.get('whatsapp') || ''),
        address: String(formData.get('address') || ''),
        email: String(formData.get('email') || ''),
        courseId,
        studyMode: String(formData.get('study-mode') || 'online'),
        studyPrivacy: String(formData.get('study-privacy') || 'group'),
      };
      const { data, error } = await supabase.functions.invoke('admissions-submit', {
        body: payload,
        headers: { 'x-locale': locale },
      });

      if (error) {
        // The function's own sentence is what the family should read: it says
        // closed or unavailable in their language, and it never carries a
        // database detail.
        let serverMessage: string | null = null;
        let serverCode: string | null = null;
        try {
          const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
          if (context && typeof context.json === 'function') {
            const parsed = (await context.json()) as { message?: unknown; error?: unknown };
            if (typeof parsed?.message === 'string') serverMessage = parsed.message;
            if (typeof parsed?.error === 'string') serverCode = parsed.error;
          }
        } catch {
          serverMessage = null;
          serverCode = null;
        }
        if (serverMessage) {
          setNotice({ kind: 'error', message: serverMessage });
          return;
        }
        // The server refused the age against the programme's band: the sentence
        // is the same one the browser shows, built here from the same rule.
        if (serverCode === 'outside_band' && selectedCourse) {
          const age = computeAgeFromIso(birthDate);
          if (age !== null) {
            setNotice({
              kind: 'error',
              message: ageBandMessage({
                age,
                minAge: selectedCourse.min_age,
                maxAge: selectedCourse.max_age,
                course: selectedCourse,
                locale,
              }),
            });
            return;
          }
        }
        throw error;
      }

      const admissionId: string = (data as { admissionId?: string } | null)?.admissionId ?? '';
      setSubmittedAdmissionId(admissionId || null);
      setNotice({
        kind: 'success',
        message:
          locale === 'ar'
            ? `تم استلام طلب التحاق بنجاح وحُفظ في سجل القبول رقم ${admissionId.slice(0, 8)}… — حالته الآن: بانتظار مراجعة لجنة القبول. سيتواصل المسؤول عبر قناة الاتصال المسجلة. بعد الموافقة هنطلب الرقم القومي وصورة الطالب من صفحة الطالب.`
            : `Application received and recorded in the admissions register (${admissionId.slice(0, 8)}…) — status: pending review. The admissions committee will contact you through the registered channel. After approval, the national ID and the student photo are requested from the student page.`,
      });
    } catch (err: unknown) {
      const humanized = humanizeAdmissionError(
        err instanceof Error ? err : null,
      );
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
      {preview && (
        <section className="section wrap">
          <p className="notice" role="status">
            {previewNotice(locale)}
          </p>
        </section>
      )}

      <section className="page-banner">
        <div className="wrap">
          <h1>{locale === 'ar' ? 'القبول والتسجيل' : 'Admissions'}</h1>
          <p>
            {locale === 'ar'
              ? 'راجع معلومات التسجيل واعرف حالة التسجيل الحالية.'
              : 'Review the registration information and the current registration state.'}
          </p>
          {/* Owner decision 2026-12-20 (UX report, finding 7): say plainly that
              registration happens online and there is no in-person registration
              at the academy. Nothing offline is opened; the WhatsApp route is
              where anyone who cannot use the form is helped. */}
          <p>
            {locale === 'ar'
              ? 'التسجيل يتم أونلاين من الموقع فقط، ولا يوجد تسجيل حضوري في المقر.'
              : 'Registration happens online, from this site only, and there is no in-person registration at the academy.'}
          </p>
          {/* The number is the academy's own, taken from the one place the site
              keeps its contact channels (contactChannels.ts), so this button dials
              the same number as the header, the footer and the certificate page. */}
          <p>
            <a
              className="button button-light"
              href={whatsappUrlFor('registration', locale)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {locale === 'ar'
                ? 'مش قادر تكمل الاستمارة؟ كلّمنا على واتساب'
                : 'Cannot complete the form? Message us on WhatsApp'}{' '}
              <span aria-hidden="true">→</span>
            </a>
          </p>
        </div>
      </section>

      <section className="section wrap form-layout">
        <div>
          <h2>
            {formOpen
              ? locale === 'ar'
                ? 'ابدأ طلب التحاقك.'
                : 'Start your registration.'
              : locale === 'ar'
                ? 'التسجيل أونلاين.'
                : 'Online registration.'}
          </h2>
          <p className="intro-copy">
            {locale === 'ar'
              ? 'تسجيل الكورسات بيحتاج بيانات الطالب وولي الأمر، والطلبات بتُعرض على لجنة القبول الرسمية للأكاديمية. راجع حالة التسجيل قبل ما تبدأ.'
              : 'Course registration needs the student and guardian details, and applications go to the academy admissions committee. Check the registration state before you start.'}
          </p>
          {contactRequestOpen && (
            <div className="contact-request-invite">
              <h3>
                {locale === 'ar' ? 'عايز الأكاديمية تكلمك الأول؟' : 'Prefer the academy to call you first?'}
              </h3>
              <p>
                {locale === 'ar'
                  ? 'اترك اسمك ورقمك. إذا تمكنت الأكاديمية من المتابعة، ستتواصل معك على هذا الرقم. لا نحتاج رقمًا قوميًا ولا مستندات في هذه الخطوة.'
                  : 'Leave your name and number. If the academy can follow up, it will contact you on that number. No national ID or documents at this step.'}
              </p>
              <Link className="button button-blue" to={href('/contact-request')}>
                {locale === 'ar' ? 'اطلب مكالمة' : 'Request a call'} <span aria-hidden="true">→</span>
              </Link>
            </div>
          )}

          {formOpen && (
          <div className="notice" style={{ marginTop: 20 }}>
            {locale === 'ar'
              ? 'بياناتكم في أمان: جميع البيانات مشفّرة ومؤمّنة وفقًا لقانون حماية البيانات الشخصية، وتتعهد الأكاديمية بعدم مشاركة أي بيانات شخصية أو تداولها خارج نطاق العملية التعليمية.'
              : 'Your data is safe: all data is encrypted and secured in accordance with personal data protection law, and the academy undertakes not to share or circulate any personal data outside the scope of the educational process.'}
          </div>
          )}
        </div>

        {notice && <StatusPanel kind={notice.kind === 'error' ? 'error' : 'success'} message={notice.message} />}

        {!preview && (intake === 'checking' || (intake === 'open' && catalogueState === 'checking')) && (
          <p className="form-message" role="status">
            {locale === 'ar' ? 'بنتحقق من حالة التسجيل…' : 'Checking the registration state…'}
          </p>
        )}

        {closedPanel && (
          <div className="panel-form contact-request-closed" data-state={closedByGate ? 'closed' : catalogueState}>
            <h3 className="contact-request-closed-title">
              {closedByGate
                ? locale === 'ar'
                  ? 'التسجيل أونلاين مغلق حاليًا.'
                  : 'Online registration is closed right now.'
                : locale === 'ar'
                  ? 'تعذّر التحقق من حالة التسجيل أونلاين حاليًا.'
                  : 'We cannot confirm the online registration state right now.'}
            </h3>
            <p>
              {closedByGate
                ? locale === 'ar'
                  ? 'لا يوجد برنامج مفتوح للتسجيل من الموقع في الوقت الحالي. تواصل معنا على واتساب لنساعدك على إكمال الخطوة التالية.'
                  : 'No programme is open for online registration at the moment. Message us on WhatsApp and we will help you take the next step.'
                : locale === 'ar'
                  ? 'لتفادي عرض استمارة قد لا تُسجَّل، لا تُعرض استمارة حاليًا. تواصل معنا على واتساب لنساعدك على إكمال الخطوة التالية.'
                  : 'So we do not show a form that might not save, no form is shown right now. Message us on WhatsApp and we will help you take the next step.'}
            </p>
            <a
              className="button button-blue"
              href={whatsappUrlFor('registration', locale)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {CONTACT_LABELS.whatsapp[locale]} <span aria-hidden="true">→</span>
            </a>
          </div>
        )}

        {formOpen && (
        <form
          className="panel-form"
          onSubmit={handleSubmit}
          autoComplete="off"
          noValidate
          onInput={(event) => {
            const target = event.target as HTMLInputElement | HTMLSelectElement | null;
            if (target && 'checkValidity' in target && target.checkValidity()) {
              target.classList.remove('field-invalid');
            }
            if (stepError) setStepError(null);
          }}
        >
          {/* Progress bar: 5 steps per owner directive */}
          <div className="steps-progress" role="group" aria-label={locale === 'ar' ? 'تقدم التسجيل' : 'Registration progress'}>
            <div className="steps-progress-head">
              <span className="steps-progress-step">
                {locale === 'ar' ? `الخطوة ${step + 1} من ${STEPS.length}` : `Step ${step + 1} of ${STEPS.length}`}
              </span>
              <span className="steps-progress-name">{locale === 'ar' ? STEPS[step].ar : STEPS[step].en}</span>
            </div>
            <div
              className="steps-progress-track"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={STEPS.length}
              aria-valuenow={step + 1}
              aria-valuetext={
                locale === 'ar'
                  ? `الخطوة ${step + 1} من ${STEPS.length}: ${STEPS[step].ar}`
                  : `Step ${step + 1} of ${STEPS.length}: ${STEPS[step].en}`
              }
            >
              <span
                className="steps-progress-fill"
                style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
              />
            </div>
          </div>

          {/* STEP 1 — Program & enrollment (owner directive: programme first, because it defines the age window) */}
          <div ref={(el) => { stepPanelRefs.current[0] = el; }} className="step-panel" hidden={step !== 0}>
            <h3 className="step-title">{locale === 'ar' ? 'بيانات البرنامج والتسجيل' : 'Program & enrollment'}</h3>

            {selectedCourse && (
              <p className="notice" role="status">
                {locale === 'ar' ? 'اخترت: ' : 'You chose: '}
                {programmeLabel(selectedCourse, locale)}
                {selectedCourse.min_age !== null && selectedCourse.max_age !== null
                  ? locale === 'ar'
                    ? ` (من ${selectedCourse.min_age} إلى ${selectedCourse.max_age} سنوات)`
                    : ` (ages ${selectedCourse.min_age}–${selectedCourse.max_age})`
                  : ''}
                {locale === 'ar'
                  ? ' — أكمل باقي خطوات التسجيل، ويمكنك تغيير الاختيار من القائمة.'
                  : ' — complete the remaining registration steps; you can change it from the list.'}
              </p>
            )}

            <label>
              {locale === 'ar' ? 'اختر البرنامج التدريبي أولًا' : 'Choose the training programme first'}
              <select
                name="program"
                required
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
              >
                <option value="" disabled>
                  {locale === 'ar' ? 'اختر برنامجًا...' : 'Choose a programme...'}
                </option>
                {shownCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {programmeLabel(c, locale)}
                    {c.min_age !== null && c.max_age !== null
                      ? ` (${locale === 'ar' ? `من ${c.min_age} إلى ${c.max_age} سنوات` : `ages ${c.min_age}–${c.max_age}`})`
                      : ''}
                  </option>
                ))}
              </select>
            </label>



            <p className="form-footnote" style={{ marginTop: -6 }}>
              {selectedCourse
                ? ageBandPhrase(selectedCourse, locale)
                  ? locale === 'ar'
                    ? `البرنامج المختار يقبل: ${ageBandPhrase(selectedCourse, locale)} — سيُتحقق من عمر الطالب في الخطوة التالية.`
                    : `Selected programme accepts: ${ageBandPhrase(selectedCourse, locale)} — the student age is checked in the next step.`
                  : locale === 'ar'
                    ? 'أكمل باقي خطوات التسجيل، ويمكنك تغيير الاختيار من القائمة.'
                    : 'Complete the remaining registration steps; you can change the choice from the list.'
                : locale === 'ar'
                  ? 'اختر البرنامج الأول لتكمل التسجيل.'
                  : 'Choose a programme first to continue.'}
            </p>

            {/* Owner decision 2026-12-20 (D2): offline appears and is marked
                not available; the database refuses it independently until the
                owner opens it. */}
            <label>
              {locale === 'ar' ? 'نظام الدراسة' : 'Study mode'}
              <select name="study-mode" required defaultValue="online">
                <option value="online">{locale === 'ar' ? 'أونلاين' : 'Online'}</option>
                <option value="offline" disabled>
                  {locale === 'ar' ? 'أوفلاين — غير متاح حاليًا' : 'Offline — not available yet'}
                </option>
              </select>
            </label>
            <p className="form-footnote" style={{ marginTop: -6 }}>
              {locale === 'ar'
                ? 'التسجيل الأوفلاين هيتفتح لما الأكاديمية تعلن عنه، وبنعرضه هنا عشان تعرف إنه موجود.'
                : 'Offline registration opens when the academy announces it. It is shown here so you know it exists.'}
            </p>

            {/* Group or private study: the schema already carries the flag on
                the group, so the choice travels with the application. */}
            <fieldset>
              <legend>{locale === 'ar' ? 'طريقة الدراسة' : 'Study arrangement'}</legend>
              <label className="radio-row">
                <input type="radio" name="study-privacy" value="group" defaultChecked />
                {locale === 'ar' ? 'مجموعة' : 'Group'}
              </label>
              <label className="radio-row">
                <input type="radio" name="study-privacy" value="private" />
                {locale === 'ar' ? 'خاصة' : 'Private'}
              </label>
            </fieldset>
          </div>

          {/* STEP 2 — Personal details (English name, DOB, country) */}
          <div ref={(el) => { stepPanelRefs.current[1] = el; }} className="step-panel" hidden={step !== 1}>
            <h3 className="step-title">{locale === 'ar' ? 'البيانات الشخصية' : 'Personal details'}</h3>

            {/* Owner decision 2026-12-20 (D7): two fields, one Arabic and one
                English, both required. Neither is a translation of the other. */}
            <label>
              {locale === 'ar' ? 'اسم الطالب بالعربي' : 'Student name in Arabic'}
              <input
                type="text"
                name="student-name-ar"
                required
                dir="rtl"
                autoComplete="off"
                title={
                  locale === 'ar'
                    ? 'الاسم بالحروف العربية، الاسم الأول واسم العائلة على الأقل'
                    : 'Arabic letters, at least a first name and a family name'
                }
                placeholder={locale === 'ar' ? 'مثال: أحمد محمد حسن' : 'e.g., أحمد محمد حسن'}
              />
            </label>

            <div className="form-grid-2">
              {/* English letters only, so the field types left to right even on
                  the Arabic page (owner decision 2026-12-20). */}
              <label>
                {locale === 'ar' ? 'الاسم الثلاثي للطالب (بالإنجليزية)' : 'Student full name (English)'}
                <input
                  type="text"
                  name="student-name"
                  required
                  minLength={12}
                  autoComplete="name"
                  dir="ltr"
                  pattern="[A-Za-z\x20\x27\x2D]+"
                  title={locale === 'ar' ? 'الاسم بالإنجليزية، 12 حرفًا على الأقل' : 'English letters only, at least 12 characters'}
                  placeholder={locale === 'ar' ? 'مثال: Ahmed Mohamed Hassan' : 'e.g., Ahmed Mohamed Hassan'}
                />
              </label>
              <label>
                {locale === 'ar' ? 'تاريخ الميلاد' : 'Date of birth'}
                <input
                  type="date"
                  name="dob"
                  required
                  min={selectedCourse?.max_age != null ? isoYearsAgo(selectedCourse.max_age) : undefined}
                  max={selectedCourse?.min_age != null ? isoYearsAgo(selectedCourse.min_age) : undefined}
                  title={
                    selectedCourse && ageBandPhrase(selectedCourse, locale)
                      ? locale === 'ar'
                        ? `البرنامج المختار يقبل ${ageBandPhrase(selectedCourse, locale)}`
                        : `The selected programme accepts ${ageBandPhrase(selectedCourse, locale)}`
                      : locale === 'ar'
                        ? 'اختر البرنامج أولًا'
                        : 'Choose the programme first'
                  }
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </label>
            </div>

            <label>
              {locale === 'ar' ? 'الدولة' : 'Country'}
              <select name="country" required defaultValue="EG">
                {COUNTRIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {locale === 'ar' ? c.ar : c.en}
                  </option>
                ))}
              </select>
            </label>

            <p className="form-footnote" style={{ marginTop: -6 }}>
              {selectedCourse
                ? ageBandPhrase(selectedCourse, locale)
                  ? locale === 'ar'
                    ? `يُقبل العمر ${ageBandPhrase(selectedCourse, locale)} حسب البرنامج المختار (${programmeLabel(selectedCourse, locale)}).`
                    : `Accepted age: ${ageBandPhrase(selectedCourse, locale)} for the selected programme (${programmeLabel(selectedCourse, locale)}).`
                  : null
                : locale === 'ar'
                  ? 'لم يُحدد برنامج بعد — ارجع للخطوة السابقة واختر البرنامج.'
                  : 'No programme selected yet — go back one step and choose a programme.'}
            </p>
          </div>

          {/* STEP 3 — Contact details */}
          <div ref={(el) => { stepPanelRefs.current[2] = el; }} className="step-panel" hidden={step !== 2}>
            <h3 className="step-title">{locale === 'ar' ? 'بيانات التواصل' : 'Contact details'}</h3>
            <div className="form-grid-2">
              <label>
                {locale === 'ar' ? 'رقم هاتف ولي الأمر' : 'Guardian phone'}
                <input
                  type="tel"
                  name="guardian-phone"
                  required
                  inputMode="tel"
                  maxLength={16}
                  pattern={PHONE_PATTERN.source}
                  title={locale === 'ar' ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}
                  placeholder={locale === 'ar' ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}
                  autoComplete="tel"
                />
              </label>
              <label>
                {locale === 'ar' ? 'رقم WhatsApp للمتابعة' : 'WhatsApp for follow-up'}
                <input
                  type="tel"
                  name="whatsapp"
                  required
                  inputMode="tel"
                  maxLength={16}
                  pattern={PHONE_PATTERN.source}
                  title={locale === 'ar' ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}
                  placeholder={locale === 'ar' ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}
                  autoComplete="tel"
                />
              </label>
            </div>
          </div>

          {/* STEP 4 — Address & Email */}
          <div ref={(el) => { stepPanelRefs.current[3] = el; }} className="step-panel" hidden={step !== 3}>
            <h3 className="step-title">{locale === 'ar' ? 'العنوان والبريد الإلكتروني' : 'Address & Email'}</h3>
            <label>
              {locale === 'ar' ? 'العنوان التفصيلي' : 'Detailed address'}
              <input type="text" name="address" required placeholder={locale === 'ar' ? 'المحافظة / المدينة / الشارع / رقم المبنى / علامة مميزة' : 'Governorate / City / Street / Building / Landmark'} autoComplete="street-address" />
            </label>
            <label>
              {locale === 'ar' ? 'البريد الإلكتروني للطالب أو ولي الأمر' : 'Student or guardian email'}
              <input type="email" name="email" required autoComplete="email" />
            </label>
          </div>

          {stepError && (
            <p className="form-message is-error" role="alert">
              {stepError}
            </p>
          )}

          <div className="step-actions">
            {step > 0 && (
              <button
                className="button-secondary"
                type="button"
                onClick={prevStep}
              >
                <span aria-hidden="true">←</span> {locale === 'ar' ? 'السابق' : 'Previous'}
              </button>
            )}
            {step < STEPS.length - 1 && (
              <button
                className="button button-blue"
                type="button"
                onClick={nextStep}
              >
                {locale === 'ar' ? 'التالي' : 'Next'} <span aria-hidden="true">→</span>
              </button>
            )}
            {step === STEPS.length - 1 && (
              <button className="button button-blue" type="submit" disabled={submitting || submittedAdmissionId !== null}>
                {submitting
                  ? locale === 'ar' ? 'جارٍ إرسال الطلب…' : 'Submitting…'
                  : submittedAdmissionId
                    ? locale === 'ar' ? 'تم استلام الطلب' : 'Application received'
                    : locale === 'ar' ? 'إرسال طلب الالتحاق' : 'Submit Application'}{' '}
                <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </form>
        )}
      </section>

      <AfterRegistrationSteps locale={locale} />

      {/* P1-2: the admissions page carries the contact channels too, so no
          public surface is left without a way to reach the academy. */}
      <ContactChannelsSection locale={locale} />
    </>
  );
}

/**
 * Owner decision 2026-12-21 (D-07, final text approved by Emam and relayed by
 * Rodaina at 16:54): this page carries this text and nothing else. It is Arabic
 * only by decision, so the English page shows the same text; there is no
 * translation, no explanation, and none of the draft clauses.
 *
 * Do not edit, re-wrap, reformat or translate this string. Its exact bytes are
 * part of the delivery and are inside the hash:
 *   168 characters, 308 bytes UTF-8
 *   sha256 1192e689b4796694c7bfeb996d49c433172aac25a8b727f5fc09bf8a2ef6ce96
 * The double space after the second «والحمايه» and the trailing space before the
 * closing quote are both intentional.
 */
const APPROVED_PRIVACY_TEXT =
  'كافه البيانات تخضع للحمايه والتشفير والحمايه  والحفاظ علي الخصوصيه ولا نسمح بتداول البيانات خارج نطاق العمليه التعليميه ولن يطلب منكم اي بيانات خاصه، شكرا لتفهمكم ذلك. ';

export function PrivacyPage() {
  const { locale } = useLocale();

  useEffect(() => {
    document.title = locale === 'ar' ? 'سياسة الخصوصية | TKA Egypt' : 'Privacy Policy | TKA Egypt';
  }, [locale]);

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{locale === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}</h1>
        </div>
      </section>

      <section className="section wrap">
        <div style={{ maxWidth: 780 }}>
          {/* pre-wrap keeps the approved double space and the trailing space as
              written; without it the browser collapses them and the rendered
              text is two characters short of the approved string. */}
          <p
            className="intro-copy"
            dir="rtl"
            lang="ar"
            style={{ whiteSpace: 'pre-wrap', textAlign: 'right' }}
          >
            {APPROVED_PRIVACY_TEXT}
          </p>
        </div>
      </section>
    </>
  );
}
