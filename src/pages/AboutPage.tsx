import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import aboutHero from '../../web/assets/about-hero.png';
import footerLogo from '../../web/assets/logo-white-header.png';
import featureGarden from '../../design-preview/assets/feature-garden.jpg';
import featureLearning from '../../design-preview/assets/feature-learning.jpg';
import featureCare from '../../design-preview/assets/feature-care.jpg';
import featureClassroom from '../../design-preview/assets/feature-classroom.jpg';

export function AboutPage() {
  const { href, locale } = useLocale();
  const isAr = locale === 'ar';

  useEffect(() => {
    document.title = isAr ? 'من نحن | TKA Egypt' : 'About Us | TKA Egypt';
  }, [isAr]);

  return (
    <>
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

      <section className="home-features reveal-on-view" aria-labelledby="features-title">
        <div className="feature-cards wrap">
          <article className="feature-card">
            <div className="feature-card-inner feature-list-card">
              <span className="feature-number">✳</span>
              <h2 id="features-title">{isAr ? 'المميزات' : 'Features'}</h2>
              <ul>
                <li>{isAr ? 'برامج محو الأمية والقراءة' : 'Literacy & Reading Programs'}</li>
                <li>{isAr ? 'التدريب التقني والمهني' : 'Tech & Vocational Training'}</li>
                <li>{isAr ? 'التعليم في مرحلة الطفولة المبكرة' : 'Early Childhood Education'}</li>
                <li>{isAr ? 'مقررات المواطنة العالمية' : 'Global Citizenship Courses'}</li>
              </ul>
            </div>
          </article>
          <article className="feature-card">
            <div className="feature-card-inner feature-photo-card">
              <img src={featureGarden} alt={isAr ? 'طالبان يتعلمان ويستكشفان في الهواء الطلق' : 'Two students learning and exploring outdoors'} />
              <div className="feature-photo-caption">
                <span>{isAr ? 'التعلم خارج الصف' : 'Learning beyond the classroom'}</span>
                <b>01</b>
              </div>
            </div>
          </article>
          <article className="feature-card">
            <div className="feature-card-inner feature-photo-card">
              <img src={featureLearning} alt={isAr ? 'طالب يبني ثقته من خلال التعلم' : 'A student building confidence through learning'} />
              <div className="feature-photo-caption">
                <span>{isAr ? 'مهارات تنمو معك' : 'Skills that grow with you'}</span>
                <b>02</b>
              </div>
            </div>
          </article>
        </div>

        <section className="home-gallery" aria-labelledby="gallery-title">
          <div className="gallery-heading wrap">
            <div>
              <p className="eyebrow eyebrow-blue">
                <span /> {isAr ? 'الحياة في TKA' : 'LIFE AT TKA'}
              </p>
              <h2 id="gallery-title">
                {isAr ? <>مكان للتعلم<br />والنمو معاً.</> : <>A place to learn<br />and grow together.</>}
              </h2>
            </div>
          </div>
          <div className="gallery-viewport" tabIndex={0} aria-label={isAr ? 'معرض الصور' : 'Photo gallery'}>
            <div className="gallery-track">
              <article className="gallery-card">
                <img src={featureCare} alt="" />
                <div>
                  <h3>{isAr ? 'اهتمام فردي ورعاية' : 'Individual Attention & Care'}</h3>
                  <p>{isAr ? 'أحجام الصفوف الصغيرة تضمن حصول كل طفل على دعم وتوجيه مخصص.' : 'Small class sizes ensure each child receives personalized support and guidance.'}</p>
                </div>
              </article>
              <article className="gallery-card">
                <img src={featureGarden} alt="" />
                <div>
                  <h3>{isAr ? 'بيئة آمنة ومحفزة' : 'Safe and Nurturing Environment'}</h3>
                  <p>{isAr ? 'المساحات المرحبة تساعد المتعلمين الصغار على الشعور بالأمان والدعم والاستعداد للاستكشاف.' : 'Welcoming spaces help young learners feel safe, supported, and ready to explore.'}</p>
                </div>
              </article>
              <article className="gallery-card">
                <img src={featureLearning} alt="" />
                <div>
                  <h3>{isAr ? 'الثقة من خلال التعلم' : 'Confidence Through Learning'}</h3>
                  <p>{isAr ? 'الأنشطة العملية تجعل المهارات الجديدة ذات معنى وسهلة التذكر وممتعة.' : 'Hands-on activities make new skills meaningful, memorable, and fun.'}</p>
                </div>
              </article>
              <article className="gallery-card">
                <img src={featureClassroom} alt="" />
                <div>
                  <h3>{isAr ? 'معلمون يلهمون' : 'Teachers Who Inspire'}</h3>
                  <p>{isAr ? 'معلمونا يفسحون مجالاً للفضول والإبداع والنمو الفردي.' : 'Our educators make room for curiosity, creativity, and individual growth.'}</p>
                </div>
              </article>
            </div>
          </div>
        </section>
      </section>

      <section className="intro-section reveal-on-view" id="programs">
        <div className="wrap intro-grid">
          <p className="eyebrow eyebrow-blue">
            <span /> {isAr ? 'تعلّم يدفعك إلى الأمام' : 'LEARNING THAT MOVES YOU FORWARD'}
          </p>
          <div>
            <h2>
              {isAr ? (
                <>الأفكار تصبح مهارات<br />عندما تضعها موضع العمل.</>
              ) : (
                <>Ideas become skills<br />when you put them to work.</>
              )}
            </h2>
            <p className="intro-copy">
              {isAr
                ? 'استكشف مسارات تعلم مصممة للأذهان الفضولية—تجمع بين التقنية والإبداع والتدريب العملي.'
                : 'Explore learning pathways made for curious minds—combining technology, creativity, and hands-on practice.'}
            </p>
            <Link className="inline-link" to={href('/about')}>
              {isAr ? 'تعرّف علينا' : 'Get to know us'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className="program-strip wrap" aria-label={isAr ? 'مجالات برامجنا' : 'Our program areas'}>
          <span>Tech Makers</span><i /><span>Techno Math</span><i /><span>Tech English</span><i /><span>Digitalization</span>
        </div>
      </section>
    </>
  );
}
