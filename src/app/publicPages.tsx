import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import heroTka from '../../web/assets/hero-tka.webp';
import aboutHero from '../../web/assets/about-hero.webp';
import techEnglishHero from '../../web/assets/tech-english-hero.webp';
import { useLocale } from '../i18n/locale';
import { useAuth } from '../features/auth/AuthProvider';
import { supabase, isSupabaseConfigured } from '../lib/supabase/client';
import { StatusPanel } from '../components/shared/StatusPanel';
import '../pages/admissions-form.css';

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

// Tech Makers marketing page (owner-supplied Arabic copy, Nov 2026).
// Rendered only for programId === 'tech-makers'; other programs keep the
// generic placeholder. Uses the official web/styles.css classes only
// (program-detail, about-values, program-grid/program-card, callout).
function TechMakersTrackCard({
  mark,
  ages,
  title,
  focus,
  track,
  locale,
  href,
}: {
  mark: string;
  ages: string;
  title: string;
  focus: string;
  track: string;
  locale: 'ar' | 'en';
  href: (to: string) => string;
}) {
  return (
    <article className="program-card">
      <div className="program-mark" aria-hidden="true">
        {mark}
      </div>
      <h2>{title}</h2>
      <p className="track-ages">{ages}</p>
      <p>{focus}</p>
      <Link
        className="inline-link"
        to={href(`/admissions?program=tech-makers&track=${track}`)}
      >
        {locale === 'ar' ? 'اكتشف المسار' : 'Discover this track'} <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}

function TechMakersContent({ locale, href }: { locale: 'ar' | 'en'; href: (to: string) => string }) {
  const isAr = locale === 'ar';

  const featureItems = isAr
    ? [
        ['01', 'التعلم بالمشاريع', 'كل مرحلة تنتهي بمشروع تطبيقي، لا بمجرد دروس نظرية.'],
        ['02', 'بيئة آمنة ومحفزة', 'تفاعل مباشر بين المدرب والطلاب في بيئة تحترم التجربة والخطأ.'],
        ['03', 'تقسيم دقيق للفئات', 'مستويات عمرية ومعرفية مدروسة لكل مجموعة.'],
        ['04', 'مهارات حقيقية للمستقبل', 'تفكير منطقي وحل مشكلات ووعي تقني يدوم.'],
        ['05', 'ذكاء اصطناعي لكل عمر', 'دمج أدوات الذكاء الاصطناعي بشكل يناسب سن الطالب.'],
        ['06', 'استقلال وشجاعة', 'تشجيع التفكير المستقل وتقليص الخوف من الخطأ.'],
        ['07', 'احترام الفروق الفردية', 'دعم الإبداع واختلاف كل طالب في الإيقاء والاهتمام.'],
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
            {isAr ? 'العودة إلى كل البرامج' : 'Back to all programs'} <span aria-hidden="true">→</span>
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
          />
          <TechMakersTrackCard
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
          />
          <TechMakersTrackCard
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
          />
        </div>
        <p className="wrap" style={{ color: 'var(--muted)', fontSize: '13px', marginTop: '20px' }}>
          {isAr
            ? 'يُحدد قبول الطالب ومساره التعليمي بعد تقييم مبدئي لمستواه المعرفي والإدراكي.'
            : 'Admission and track placement follow an initial assessment of the student’s knowledge and cognitive level.'}
        </p>
      </section>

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

      {/* Closing call to action */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <h2>{isAr ? 'جاهز لتبدأ رحلة Tech Makers؟' : 'Ready to start the Tech Makers journey?'}</h2>
          <Link className="button button-light" to={href('/admissions?program=tech-makers')}>
            {isAr ? 'ابدأ التسجيل' : 'Start registration'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}

export function ProgramDetailPage({ programId }: { programId: string }) {
  const { locale, href } = useLocale();
  const program = programs.find((p) => p.id === programId) || programs[0];
  const isTechMakers = program.id === 'tech-makers';
  const isTechEnglish = program.id === 'tech-english';
  const heroImage = isTechEnglish ? techEnglishHero : heroTka;

  useEffect(() => {
    document.title = `${program.title[locale]} | TKA Egypt`;
  }, [program, locale]);

  return (
    <>
      <Hero
        className="hero-program"
        image={heroImage}
        eyebrow={locale === 'ar' ? 'مسار تعليمي متميز' : 'TKA LEARNING PATHWAY'}
        title={program.title[locale]}
        copy={
          isTechMakers
            ? locale === 'ar'
              ? 'نبني جيلًا يفهم التكنولوجيا، ويفكّر منطقيًا، ويستخدم الذكاء الاصطناعي بوعي وإبداع.'
              : 'We build a generation that understands technology, thinks logically, and uses AI with awareness and creativity.'
            : program.summary[locale]
        }
        action={{
          href: href(`/admissions?program=${program.id}`),
          label: locale === 'ar' ? 'بدء التسجيل' : 'Start registration',
        }}
      />

      {isTechMakers ? (
        <TechMakersContent locale={locale} href={href} />
      ) : (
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
      )}
    </>
  );
}

interface LiveCourseOption {
  id: string;
  title: string;
  min_age: number | null;
  max_age: number | null;
  mode: 'approval_required' | 'free';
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

export function AdmissionsPage() {
  const { locale, href } = useLocale();
  const { user } = useAuth();

  const [step, setStep] = useState<number>(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const stepPanelRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null]);

  // Live course catalog (the admissions row must reference a real course id).
  const [courses, setCourses] = useState<LiveCourseOption[]>([]);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [notice, setNotice] = useState<AdmissionNotice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedAdmissionId, setSubmittedAdmissionId] = useState<string | null>(null);
  const [birthDate, setBirthDate] = useState<string>('');

  useEffect(() => {
    document.title = locale === 'ar' ? 'القبول والتسجيل | TKA Egypt' : 'Admissions | TKA Egypt';
  }, [locale]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('courses')
          .select('id, title, min_age, max_age, mode')
          .eq('published', true)
          .eq('mode', 'approval_required');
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

  const studentAge = (() => {
    if (!birthDate) return null;
    const dob = new Date(birthDate);
    if (Number.isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const beforeBirthday =
      today.getMonth() < dob.getMonth() ||
      (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate());
    if (beforeBirthday) age -= 1;
    return age;
  })();

  const filteredCourses = courses.filter((c) => {
    if (studentAge === null) return true;
    if (c.min_age !== null && studentAge < c.min_age) return false;
    if (c.max_age !== null && studentAge > c.max_age) return false;
    return true;
  });

  const STEPS = [
    { id: 'personal', ar: 'البيانات الشخصية', en: 'Personal details' },
    { id: 'contact', ar: 'بيانات التواصل', en: 'Contact details' },
    { id: 'address', ar: 'العنوان والبريد الإلكتروني', en: 'Address & Email' },
    { id: 'id', ar: 'المعرف الشخصي — رقم الهوية القومية', en: 'Student National ID' },
    { id: 'program', ar: 'بيانات البرنامج والتسجيل', en: 'Program & enrollment' },
  ];

  function focusFirstInvalid(panel: HTMLDivElement | null) {
    if (!panel) return;
    const invalid = panel.querySelector<HTMLInputElement | HTMLSelectElement>('.field-invalid, :invalid');
    if (invalid) {
      invalid.focus();
      invalid.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function nextStep() {
    const panel = stepPanelRefs.current[step];
    const fields = Array.from(
      panel?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select,textarea') ?? [],
    );
    const invalidFields = fields.filter((field) => !field.checkValidity());

    fields.forEach((field) => {
      field.classList.toggle('field-invalid', !field.checkValidity());
    });

    if (invalidFields.length > 0) {
      const firstLabel =
        invalidFields[0].closest('label')?.textContent?.trim().slice(0, 60) ??
        (locale === 'ar' ? 'الحقول المطلوبة' : 'the required fields');
      setStepError(
        invalidFields.length === 1
          ? locale === 'ar'
            ? `يرجى إكمال: ${firstLabel}`
            : `Please complete: ${firstLabel}`
          : locale === 'ar'
            ? `يرجى إكمال ${invalidFields.length} حقول مطلوبة، أولها: ${firstLabel}`
            : `Please complete ${invalidFields.length} required fields, starting with: ${firstLabel}`,
      );
      focusFirstInvalid(panel ?? null);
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
              ? 'تُسجَّل بيانات الكورس في سجل القبول باسمك الحالي من المصادقة فقط. الرقم القومي وأرقام التواصل والعنوان والبيانات الحساسة تُحفظ ولا تُرسل إلى سجل القبول حتى يُعتمد مسار الإرسال المشفّر المعتمد — ستتواصل معك الأكاديمية للتأكيد وإتمام التسجيل عند اعتماد الطلب.'
              : 'Only the course record is saved in the admissions register under your current signed-in identity. National ID, contact numbers, address and sensitive data are held in the form and are NOT written until the approved encrypted submission path is activated — the academy will contact you to confirm and complete the registration once the application is approved.'}
          </div>
        </div>

        {notice && <StatusPanel kind={notice.kind === 'error' ? 'error' : 'success'} message={notice.message} />}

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

          {/* STEP 1 — Personal details (English name, DOB, country) */}
          <div ref={(el) => { stepPanelRefs.current[0] = el; }} className="step-panel" hidden={step !== 0}>
            <h3 className="step-title">{locale === 'ar' ? 'البيانات الشخصية' : 'Personal details'}</h3>

            <div className="form-grid-2">
              <label>
                {locale === 'ar' ? 'الاسم الثلاثي للطالب (بالإنجليزية)' : 'Student full name (English)'}
                <input
                  type="text"
                  name="student-name"
                  required
                  autoComplete="name"
                  pattern="[A-Za-z\x20\x27\x2D]+"
                  title={locale === 'ar' ? 'يرجى كتابة الاسم بالإنجليزية فقط' : 'English letters only'}
                  placeholder={locale === 'ar' ? 'مثال: Ahmed Mohamed Hassan' : 'e.g., Ahmed Mohamed Hassan'}
                />
              </label>
              <label>
                {locale === 'ar' ? 'تاريخ الميلاد' : 'Date of birth'}
                <input type="date" name="dob" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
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
          </div>

          {/* STEP 2 — Contact details */}
          <div ref={(el) => { stepPanelRefs.current[1] = el; }} className="step-panel" hidden={step !== 1}>
            <h3 className="step-title">{locale === 'ar' ? 'بيانات التواصل' : 'Contact details'}</h3>
            <div className="form-grid-2">
              <label>
                {locale === 'ar' ? 'رقم هاتف ولي الأمر' : 'Guardian phone'}
                <input type="tel" name="guardian-phone" required inputMode="tel" placeholder={locale === 'ar' ? 'مثال: 010######### أو +20…' : 'e.g., 010######### or +20…'} autoComplete="tel" />
              </label>
              <label>
                {locale === 'ar' ? 'رقم WhatsApp للمتابعة' : 'WhatsApp for follow-up'}
                <input type="tel" name="whatsapp" required inputMode="tel" placeholder={locale === 'ar' ? 'مثال: 010######### أو +20…' : 'e.g., 010######### or +20…'} autoComplete="tel" />
              </label>
            </div>
          </div>

          {/* STEP 3 — Address & Email */}
          <div ref={(el) => { stepPanelRefs.current[2] = el; }} className="step-panel" hidden={step !== 2}>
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

          {/* STEP 4 — Student national ID */}
          <div ref={(el) => { stepPanelRefs.current[3] = el; }} className="step-panel" hidden={step !== 3}>
            <h3 className="step-title">{locale === 'ar' ? 'المعرف الشخصي — رقم الهوية القومية' : 'Student national ID'}</h3>

            <label>
              {locale === 'ar' ? 'الرقم القومي للطالب (14 رقماً)' : 'Student national ID (14 digits)'}
              <input
                type="text"
                name="national-id"
                required
                inputMode="numeric"
                pattern="[0-9]{14}"
                maxLength={14}
                placeholder="29901011234567"
                title={locale === 'ar' ? '14 رقماً' : '14 digits'}
                autoComplete="off"
              />
            </label>
          </div>

          {/* STEP 5 — Program & enrollment */}
          <div ref={(el) => { stepPanelRefs.current[4] = el; }} className="step-panel" hidden={step !== 4}>
            <h3 className="step-title">{locale === 'ar' ? 'بيانات البرنامج والتسجيل' : 'Program & enrollment'}</h3>

            <label>
              {locale === 'ar' ? 'اختر البرنامج الدراسي' : 'Select Program'}
              <select name="program" required defaultValue="">
                <option value="" disabled>
                  {locale === 'ar'
                    ? filteredCourses.length === 0
                      ? studentAge !== null
                        ? 'لا توجد كورسات مناسبة لعمرك حالياً'
                        : 'لا توجد كورسات منشورة حالياً'
                      : 'اختر برنامجًا...'
                    : filteredCourses.length === 0
                      ? studentAge !== null
                        ? 'No courses match your age yet'
                        : 'No published courses yet'
                      : 'Choose a program...'}
                </option>
                {filteredCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                    {c.min_age !== null && c.max_age !== null
                      ? ` (${locale === 'ar' ? `من ${c.min_age} إلى ${c.max_age} سنوات` : `ages ${c.min_age}–${c.max_age}`})`
                      : ''}
                  </option>
                ))}
              </select>
            </label>
            {studentAge !== null && (
              <p className="form-footnote" style={{ marginTop: -6 }}>
                {locale === 'ar'
                  ? `عُمر الطالب المحسوب: ${studentAge} سنة — تُعرض فقط الكورسات المناسبة لهذه الفئة العمرية.`
                  : `Computed student age: ${studentAge} — only age-eligible courses are listed.`}
              </p>
            )}
          </div>

          {coursesError && (
            <StatusPanel kind="error" message={`${locale === 'ar' ? 'تعذر قراءة كتالوج الكورسات' : 'Failed to load course catalog'}: ${coursesError}`} />
          )}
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
