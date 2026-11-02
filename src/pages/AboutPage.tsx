import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import aboutHero from '../../web/assets/about-hero.webp';
import footerLogo from '../../web/assets/logo-white-header.png';

export function AboutPage() {
  const { href, locale } = useLocale();
  const isAr = locale === 'ar';

  useEffect(() => {
    document.title = isAr ? 'من نحن | TKA Egypt' : 'About Us | TKA Egypt';
  }, [isAr]);

  return (
    <>
      {/* 1. HERO FRAME */}
      <section className="home-hero-frame reveal-on-view" aria-labelledby="about-title">
        <div
          className="hero hero-about"
          style={{ '--hero-image': `url("${aboutHero}")` } as React.CSSProperties}
        >
          <div
            className="hero-image"
            role="img"
            aria-label={isAr ? 'طلاب TKA ومرشد يتعاونان في مشروع' : 'TKA students and mentor collaborating on a project'}
          />
          <div className="hero-shade" />
          <div className="hero-content wrap">
            <p className="eyebrow">
              <span /> {isAr ? 'عن TKA EGYPT' : 'ABOUT TKA EGYPT'}
            </p>
            <h1 id="about-title">
              {isAr ? (
                <>مكان للتعلّم.<br />فضاء للإبداع.</>
              ) : (
                <>A place to learn.<br />A space to create.</>
              )}
            </h1>
            <p className="hero-copy">
              {isAr
                ? 'نجمع التعلم والتقنية معاً—لنساعد كل متعلم على تحويل الفضول إلى ثقة، والأفكار إلى عمل.'
                : 'We bring learning and technology together—helping every learner turn curiosity into confidence and ideas into action.'}
            </p>
            <div className="hero-actions">
              <Link className="button button-light" to={href('/programs')}>
                {isAr ? 'استكشف برامجنا' : 'Explore our programs'} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
          <div className="hero-mark" aria-hidden="true">
            <img src={footerLogo} alt="" />
          </div>
          <a className="scroll-cue" href="#our-approach">
            <span /> {isAr ? 'نهجنا' : 'OUR APPROACH'}
          </a>
        </div>
      </section>

      {/* 2. ABOUT STORY / OUR APPROACH */}
      <section className="section wrap about-story" id="our-approach">
        <p className="eyebrow eyebrow-blue">
          <span /> {isAr ? 'نهجنا التعليمي' : 'OUR APPROACH'}
        </p>
        <div>
          <h2>
            {isAr ? (
              <>التعلم يكتسب قوته<br />عندما يصبح واقعاً عملياً.</>
            ) : (
              <>Learning is powerful<br />when it becomes real.</>
            )}
          </h2>
          <p className="intro-copy">
            {isAr
              ? 'في TKA Egypt، يستكشف المتعلمون التكنولوجيا من خلال الممارسة الموجهة، وحل المشكلات الإبداعي، والمشاريع التطبيقية التي تجعل المعرفة ذات مغزى وأثر دائم.'
              : 'At TKA Egypt, learners explore technology through guided practice, creative problem-solving, and projects that make knowledge meaningful.'}
          </p>
          <Link className="inline-link" to={href('/programs')}>
            {isAr ? 'استكشف مسارات التعلم' : 'Explore learning pathways'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* 3. ABOUT VALUES */}
      <section className="about-values wrap" aria-label={isAr ? 'قيم TKA' : 'TKA Values'}>
        <article>
          <span>01</span>
          <h3>{isAr ? 'استكشف' : 'Explore'}</h3>
          <p>
            {isAr
              ? 'اطرح الأسئلة، واكتشف الإمكانات، وابنِ فضولاً معرفياً يقودك للتعلم المستمر.'
              : 'Ask questions, discover possibilities, and build curiosity.'}
          </p>
        </article>
        <article>
          <span>02</span>
          <h3>{isAr ? 'ابتكر' : 'Create'}</h3>
          <p>
            {isAr
              ? 'حوّل الأفكار النظرية إلى مشاريع عملية ملموسة من خلال التعلم التوجيهي التفاعلي.'
              : 'Turn ideas into practical projects through guided learning.'}
          </p>
        </article>
        <article>
          <span>03</span>
          <h3>{isAr ? 'تطوّر' : 'Grow'}</h3>
          <p>
            {isAr
              ? 'ابنِ مهاراتك خطوة بخطوة وانطلق نحو المستقبل بثقة وإتقان واحترافية.'
              : 'Build skills step by step and move forward with confidence.'}
          </p>
        </article>
      </section>

      {/* 4. CALLOUT */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <p className="eyebrow">
            <span /> {isAr ? 'تعلّم مع TKA EGYPT' : 'LEARN WITH TKA'}
          </p>
          <h2>
            {isAr
              ? 'استكشف مسارات التعلم وابدأ رحلتك معنا اليوم.'
              : 'Explore the learning pathways and start your journey today.'}
          </h2>
          <Link className="button button-light" to={href('/programs')}>
            {isAr ? 'عرض البرامج الدراسية' : 'View programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
