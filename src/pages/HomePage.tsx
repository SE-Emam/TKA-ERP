import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { GalleryTeaser } from '../features/gallery/GalleryTeaser';
import { useLocale } from '../i18n/locale';
// Use the existing WebP variant: visually identical, 219 KB instead of 7 MB
// (the PNG is the site's largest payload and its LCP element).
import heroTka from '../assets/hero-tka.webp';
import {
  AcademyFactsBand,
  FollowUpEvaluationSection,
  HomeFaqSection,
  TechMakersTracksSection,
} from '../app/publicPages';
import './home-page.css';

export function HomePage() {
  const { href, locale } = useLocale();
  const isAr = locale === 'ar';

  useEffect(() => {
    document.title = isAr ? 'TKA Egypt | تعلّم، أبدع، انمو' : 'TKA Egypt | Learn, Make, Grow';
  }, [isAr]);

  return (
    <>
      <section className="home-hero-frame reveal-on-view" aria-labelledby="home-title">
        <div
          className="hero hero-home"
          style={{ '--hero-image': `url("${heroTka}")` } as React.CSSProperties}
        >
          <div
            className="hero-image"
            role="img"
            aria-label={isAr ? 'طلاب TKA يتعلمون معاً مع تميمة الأكاديمية' : 'TKA students learning together with the academy mascot'}
          />
          <div className="hero-shade" />
          <div className="hero-content wrap">
            <h1 id="home-title" className="home-title-reveal">
              {isAr ? (
                <>نجمع التعلم والتقنية<br />لنبني مهارات عملية.</>
              ) : (
                <>We combine learning and technology<br />to build practical skills.</>
              )}
            </h1>
            <div className="hero-actions hero-actions-reveal">
              <Link className="button button-light" to={href('/admissions')}>
                {isAr ? 'قدّم دلوقتي' : 'Apply Now'} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <AcademyFactsBand locale={locale} />

      <GalleryTeaser />

      <section className="intro-section about-intro" id="our-approach">
        <div className="wrap intro-grid">
          <div>
            <h2>
              {isAr ? (
                <>التعلم قوي<br />عندما يصبح واقعاً.</>
              ) : (
                <>Learning is powerful<br />when it becomes real.</>
              )}
            </h2>
            <p className="intro-copy">
              {isAr
                ? 'في TKA Egypt، يستكشف المتعلم التقنية من خلال التدريب الموجّه وحل المشكلات إبداعياً والمشاريع التي تجعل المعرفة ذات معنى.'
                : 'At TKA Egypt, learners explore technology through guided practice, creative problem-solving, and projects that make knowledge meaningful.'}
            </p>
            <Link className="inline-link" to={href('/programs')}>
              {isAr ? 'استكشف مسارات التعلم' : 'Explore learning pathways'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className="about-values wrap">
          <article>
            <span>01</span>
            <h3>{isAr ? 'استكشف' : 'Explore'}</h3>
            <p>{isAr ? 'اطرح الأسئلة، واكتشف الإمكانيات، وابنِ الفضول.' : 'Ask questions, discover possibilities, and build curiosity.'}</p>
          </article>
          <article>
            <span>02</span>
            <h3>{isAr ? 'أنشئ' : 'Create'}</h3>
            <p>{isAr ? 'حوّل الأفكار إلى مشاريع عملية من خلال التعلم الموجّه.' : 'Turn ideas into practical projects through guided learning.'}</p>
          </article>
          <article>
            <span>03</span>
            <h3>{isAr ? 'انمو' : 'Grow'}</h3>
            <p>{isAr ? 'ابنِ المهارات خطوة بخطوة وتقدم بثقة.' : 'Build skills step by step and move forward with confidence.'}</p>
          </article>
        </div>
      </section>

      <FollowUpEvaluationSection locale={locale} />

      <TechMakersTracksSection locale={locale} href={href} />

      <HomeFaqSection locale={locale} />
    </>
  );
}
