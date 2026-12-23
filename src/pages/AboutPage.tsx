import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import { ABOUT_TEAM } from './aboutTeam';
import {
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
  FACEBOOK_URL,
  whatsappUrlFor,
} from '../lib/contactChannels';
import { IconFacebook, IconMail, IconWhatsApp } from '../features/student/icons';
import aboutHero from '../assets/about-hero.webp';
import ceoPortrait from '../assets/ceo-portrait.webp';
import ceoAvatar from '../assets/ceo-avatar.webp';
import './about-page.css';

interface StrategicObjective {
  num: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}

const STRATEGIC_OBJECTIVES: StrategicObjective[] = [
  {
    num: '01',
    titleAr: 'بناء العقلية الهندسية',
    titleEn: 'Building the engineering mindset',
    descAr: 'تدريب المتعلمين على تفكيك المشكلات المعقدة وحلها بخطوات منطقية متسلسلة (التفكير الحسابي).',
    descEn: 'Training learners to break complex problems down and solve them through ordered logical steps (computational thinking).',
  },
  {
    num: '02',
    titleAr: 'التمكين التقني المبكر والمتقدم',
    titleEn: 'Early and advanced technical empowerment',
    descAr: 'التأسيس السليم في لغات البرمجة وعلوم البيانات والذكاء الاصطناعي، وتهيئة الطلاب لمواكبة سوق العمل المستقبلي.',
    descEn: 'Solid foundations in programming languages, data science, and AI, preparing students to keep pace with the future job market.',
  },
  {
    num: '03',
    titleAr: 'الجودة والاعتمادية',
    titleEn: 'Quality & reliability',
    descAr: 'تقديم محتوى تعليمي يضاهي المناهج الجامعية العالمية (مثل فلسفة CS50)، مع تبسيطه ليناسب استيعاب كل فئة.',
    descEn: 'Delivering educational content that rivals world-class university curricula (in the philosophy of CS50), simplified to fit each audience.',
  },
  {
    num: '04',
    titleAr: 'اكتشاف المواهب ورعايتها',
    titleEn: 'Discovering & nurturing talent',
    descAr: 'توفير مسارات متخصصة للطلاب المتميزين ودعمهم لبناء «سابقة أعمال» حقيقية والمشاركة في المسابقات الدولية.',
    descEn: 'Dedicated pathways for standout students, supporting them to build a real portfolio and compete in international contests.',
  },
  {
    num: '05',
    titleAr: 'جسور إلى سوق العمل',
    titleEn: 'Bridges to the job market',
    descAr: 'برامج تطبيقية للشباب والخريجين تربط التعلم بالمشروعات الواقعية ومتطلبات سوق العمل الرقمي.',
    descEn: 'Applied programs for youth and graduates that connect learning to real projects and the demands of the digital job market.',
  },
];

export function AboutPage() {
  const { href, locale } = useLocale();
  const isAr = locale === 'ar';

  // Strategic objectives accordion state (first open by default)
  const [openObjectives, setOpenObjectives] = useState<Record<number, boolean>>({ 0: true });

  const toggleObjective = (index: number) => {
    setOpenObjectives((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  useEffect(() => {
    document.title = isAr ? 'من نحن | TKA Egypt' : 'About Us | TKA Egypt';
  }, [isAr]);

  return (
    <div className="about-page-root">
      {/* 1. HERO SECTION (Ported from the retired static hero() function) */}
      <section
        className="hero hero-about"
        style={{ '--hero-image': `url('${aboutHero}')` } as React.CSSProperties}
      >
        <div className="hero-shade" />
        <div className="hero-content wrap">
          <h1 id="about-title">
            {isAr ? (
              <>
                مكان للتعلّم.
                <br />
                فضاء للإبداع.
              </>
            ) : (
              <>
                A place to learn.
                <br />
                A space to create.
              </>
            )}
          </h1>
          <p className="hero-copy">
            {isAr
              ? 'نساعد كل طالب على تحويل الفضول إلى ثقة والأفكار إلى عمل مكلل بالطموحات لمستقبل أفضل'
              : 'We help every student turn curiosity into confidence and ideas into work fulfilled with ambition for a better future.'}
          </p>
          <div className="hero-actions">
            <Link className="button button-light" to={href('/programs')}>
              {isAr ? 'شوف برامجنا' : 'Explore our programs'}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. WHO WE ARE */}
      <section className="section wrap about-story" aria-label={isAr ? 'من نحن' : 'Who We Are'}>
        <div className="about-story-content">
          <p className="about-story-msg">
            {isAr
              ? 'تأسست TKA-Egypt في ديسمبر 2015، ورُخّصت في 17 يناير 2016. أخذنا على عاتقنا مسؤولية إعادة صياغة مفهوم تعليم التكنولوجيا، وTKA-Egypt بيئة تعليمية متكاملة تقدم مسارات تعليمية متدرجة تلائم مختلف الفئات والمستويات.'
              : 'TKA-Egypt was founded in December 2015 and licensed on 17 January 2016. We have taken on the mission of redefining technology education, and TKA-Egypt is an integrated learning environment offering graded pathways that fit every age group and level.'}
          </p>
          <p className="about-story-msg">
            {isAr
              ? 'نُدرّب الأطفال والشباب والخريجين على البرمجة والذكاء الاصطناعي وعلوم البيانات، من خلال مناهج عالمية نوطّنها لتناسب العقول الشابة، وننقل المتعلم من مجرد «مستهلك» للألعاب والتطبيقات إلى «مبتكر» و«صانع» لها، عبر تأسيس قوي في علوم الحاسب والذكاء الاصطناعي والتفكير الحسابي.'
              : 'We train children, youth, and graduates in programming, artificial intelligence, and data science through world-class curricula we localize to fit young minds, moving every learner from playing games and apps to building them, on strong foundations in computer science, AI, and computational thinking.'}
          </p>
        </div>
      </section>

      {/* 3+4. VISION & MISSION + STRATEGIC OBJECTIVES — desktop-only two-column layout */}
      <section
        className="section wrap about-merged-section"
        aria-labelledby="about-vm-title about-objectives-title"
      >
        <div className="about-merged">
          <div className="about-vm-column">
            <div>
              <h2 id="about-vm-title">
                {isAr ? 'رؤيتنا ورسالتنا.' : 'Our vision & mission.'}
              </h2>
            </div>
            <div className="about-vm">
            <article className="program-card" aria-labelledby="about-vision-title">
              <h3 id="about-vision-title" className="about-vm-title">
                {isAr ? 'رؤيتنا' : 'Our Vision'}
                <span className="en">OUR VISION</span>
              </h3>
              <p className="about-vm-copy">
                {isAr
                  ? 'أن نكون الوجهة الأولى والأكثر ثقة في مصر والوطن العربي لبناء العقول التقنية الشابة، وتمكين الكوادر القادرة على قيادة التحول الرقمي وصناعة التكنولوجيا، تماشيًا مع رؤية «مصر 2030».'
                  : 'To be the first and most trusted destination in Egypt and the Arab world for building young tech minds, enabling talent capable of leading the digital transformation, in line with Egypt Vision 2030.'}
              </p>
            </article>
            <article className="program-card" aria-labelledby="about-mission-title">
              <h3 id="about-mission-title" className="about-vm-title">
                {isAr ? 'رسالتنا' : 'Our Mission'}
                <span className="en">OUR MISSION</span>
              </h3>
              <p className="about-vm-copy">
                {isAr
                  ? 'توفير بيئة تعليمية تفاعلية ومبتكرة تعتمد على فلسفة الاستنتاج وحل المشكلات بدلًا من التلقين، وتطوير مهارات التفكير المنطقي والحسابي لدى المتعلمين، وتزويدهم بأدوات العصر الرقمي من خلال تدريب عملي عالي الجودة على أيدي نخبة من الخبراء والمهندسين، مع مسارات مخصصة للأطفال والشباب والخريجين.'
                  : 'To provide an interactive, innovative learning environment built on inference and problem-solving rather than rote teaching, developing logical and computational thinking, and equipping learners with the tools of the digital age through high-quality practical training led by experts and engineers, with dedicated pathways for children, youth, and graduates.'}
              </p>
            </article>
            </div>
          </div>

          <div className="about-objectives-column">
            <div>
              <h2 id="about-objectives-title">
                {isAr ? 'أهدافنا الاستراتيجية.' : 'Our strategic objectives.'}
              </h2>
            </div>
            <div className="about-objectives-list" role="region" aria-label={isAr ? 'قائمة الأهداف الاستراتيجية' : 'Strategic objectives list'}>
          {STRATEGIC_OBJECTIVES.map((obj, index) => {
            const isOpen = !!openObjectives[index];
            const title = isAr ? obj.titleAr : obj.titleEn;
            const desc = isAr ? obj.descAr : obj.descEn;

            return (
              <article
                key={obj.num}
                className={`about-objective-item ${isOpen ? 'is-open' : ''}`}
              >
                <button
                  type="button"
                  className="about-objective-trigger"
                  onClick={() => toggleObjective(index)}
                  aria-expanded={isOpen}
                  aria-controls={`objective-desc-${obj.num}`}
                  aria-label={
                    isOpen
                      ? (isAr ? `إغلاق وصف: ${title}` : `Collapse description for: ${title}`)
                      : (isAr ? `فتح وصف: ${title}` : `Expand description for: ${title}`)
                  }
                >
                  <div className="about-objective-head">
                    <span className="about-objective-num">{obj.num}</span>
                    <h3 className="about-objective-title">{title}</h3>
                  </div>
                  <span className="about-objective-arrow" aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </span>
                </button>
                <div
                  id={`objective-desc-${obj.num}`}
                  className="about-objective-body"
                  hidden={!isOpen}
                >
                  <p>{desc}</p>
                </div>
              </article>
            );
          })}
            </div>
          </div>
        </div>
      </section>

      {/* 5. CEO MESSAGE */}
      <section className="section wrap about-ceo-section" aria-label={isAr ? 'رسالة المدير التنفيذي' : 'A message from our CEO'}>
        <article className="about-ceo-card">
          {/* Portrait (Desktop & Tablet): the founder's photograph, with the
              brand mark over a scrim; the initials stay as the fallback. */}
          <div
            className={`about-ceo-portrait has-portrait${isAr ? '' : ' is-mirrored'}`}
            aria-hidden="true"
            style={{ '--ceo-image': `url("${ceoPortrait}")` } as React.CSSProperties}
          >
            <span className="about-ceo-mark">TKA-EGYPT</span>
            <span className="about-ceo-initial">
              {isAr ? 'إ' : 'E'}
            </span>
            <span className="about-ceo-since">
              {isAr ? 'منذ ديسمبر ٢٠١٥' : 'SINCE DECEMBER 2015'}
            </span>
          </div>
          <div className="about-ceo-content">
            <div className="about-ceo-body">
              <p className="about-ceo-lead">
                {isAr
                  ? 'بصفتي مهندس تقني وأبًا، أدرك تمامًا أن الاستثمار الحقيقي ليس في ما نتركه لأبنائنا، بل في الأفكار والأدوات التي نزرعها في عقولهم. التكنولوجيا اليوم لم تعد مقتصرة على الشاشات أو الألعاب، بل أصبحت لغة العالم، والذكاء الاصطناعي هو أبجديتها الجديدة.'
                  : 'As a technical engineer and a parent, I know that the real investment is not what we leave our children, but the ideas and tools we plant in their minds. Technology is no longer just screens and games. It is the language of the world, and artificial intelligence is its new alphabet.'}
              </p>
              <p>
                {isAr
                  ? 'عندما أسسنا TKA-Egypt، لم يكن هدفنا إنشاء منصة تعليمية تقليدية، بل أطلقنا مشروعًا هندسيًا لصناعة العقول. نحن نرى في كل متعلم طاقةً إبداعية، ومهندسًا قادرًا على ابتكار حلول لأعقد المشكلات متى توفرت له البيئة الصحيحة والموجه المحترف. هدفنا هو وضع مفاتيح المستقبل بين أيدي أبنائنا من الأطفال والشباب والخريجين، ليكونوا قادة التغيير في عالم رقمي لا ينتظر المتأخرين. دعونا نصنع المستقبل معًا، خطوة بخطوة، وكودًا بكود.'
                  : 'When we founded TKA-Egypt, the goal was never to build a conventional learning platform. We launched an engineering project for building minds. We see in every learner a creative energy, an engineer capable of designing solutions to the hardest problems once given the right environment and a professional mentor. Our aim is to put the keys of the future in the hands of our children, kids, teens and graduates, so they lead change in a digital world that waits for no one. Let\'s build the future together, step by step, and one line of code at a time.'}
              </p>
            </div>
            <div className="about-ceo-sign">
              {/* Phone-only compact profile avatar placed beside CEO name */}
              <div className="about-ceo-avatar" aria-hidden="true">
                <img src={ceoAvatar} alt="" width={48} height={48} />
                <span className="about-ceo-avatar-initial">{isAr ? 'إ' : 'E'}</span>
              </div>
              <div className="about-ceo-sign-info">
                <span className="about-ceo-dash" aria-hidden="true" />
                <p className="about-ceo-name">
                  {isAr ? 'المهندس / إمام عبد العزيز' : 'Eng. Emam Abdullaziz'}
                </p>
                <p className="about-ceo-role">
                  {isAr
                    ? 'المدير التنفيذي والمؤسس لـ TKA-Egypt'
                    : 'Founder & CEO of TKA-Egypt'}
                </p>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Inside the academy: photo categories, written proof and student reels.
          Renders nothing until Emam supplies the material, so the page is never
          a half-built shell. */}


      {/* 6. CALLOUT */}
      <section className="section callout about-callout" aria-label={isAr ? 'استكشف مسارات التعلم' : 'Explore learning pathways'}>
        <div className="wrap callout-inner about-callout-inner">
          <h2 className="about-callout-title">
            {isAr
              ? 'استكشف مسارات التعلم.'
              : 'Explore the learning pathways.'}
          </h2>
          <Link className="button button-blue about-callout-btn" to={href('/programs')}>
            {isAr ? 'شوف البرامج' : 'View programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* 7. MANAGEMENT TEAM CARD
          Owner instruction 2026-12-18: one card at the bottom of the page titled
          فريق الإدارة, names and roles only, no photographs for anyone. His own
          message, portrait and title above are untouched. The roster is data in
          src/pages/aboutTeam.ts, so a name or a role is replaced with one edit
          there and nothing in this block changes. */}
      <section className="section wrap about-team-section" aria-labelledby="about-team-title">
        <article className="about-team-card">
          <h2 id="about-team-title" className="about-team-title">
            {isAr ? 'فريق الإدارة' : 'Management team'}
          </h2>
          <ul className="about-team-list">
            {ABOUT_TEAM.map((member) => (
              <li className="about-team-item" key={member.id}>
                {/* Each page reads in its own language: the Arabic page shows the
                    Arabic name and honorific, the English page the English ones.
                    The bdi keeps the Arabic pair one right-to-left unit inside
                    the Arabic page; nothing is forced on the English side, so
                    the page's own left-to-right flow lays it out. */}
                <span className="about-team-name">
                  {isAr ? (
                    <bdi dir="rtl">
                      {member.honorificAr} {member.nameAr}
                    </bdi>
                  ) : (
                    <>
                      {member.honorificEn} {member.nameEn}
                    </>
                  )}
                </span>
                <span className="about-team-role">{isAr ? member.roleAr : member.roleEn}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      {/* 8. CONTACT CARD
          Owner instruction 2026-12-23 (relayed by Rodaina): one card at the
          bottom of the page carrying the three public channels — Facebook,
          WhatsApp and the academy email. It is the one explicit exception to
          the rule that social links live in the footer only, and it applies to
          this page alone; nothing else on the site gains a social link.

          Built only from what the page already has: the card shell and title
          the management-team card above uses (.about-team-card /
          .about-team-title), the button row (.hero-actions) and the site's two
          button variants (.button-blue / .button-light) with the same icons the
          footer uses. No new class, no new style, no new component.

          All three destinations come from src/lib/contactChannels.ts, the file
          the footer reads, so the card and the footer cannot drift apart. The
          email address is shown as the link's own label: a visitor can read and
          copy it, not only click it. */}
      <section className="section wrap about-team-section" aria-labelledby="about-contact-title">
        <article className="about-team-card">
          <h2 id="about-contact-title" className="about-team-title">
            {isAr ? 'معلومات الاتصال' : 'Contact details'}
          </h2>
          <p>
            {isAr
              ? 'لأي استفسار عن البرامج أو التسجيل، تواصل مع الأكاديمية عبر إحدى القنوات التالية.'
              : 'For any question about the programmes or registration, reach the academy through one of these channels.'}
          </p>
          {/* The WhatsApp and Facebook buttons are labelled by their own visible
              text, so they carry no aria-label: an aria-label that does not
              repeat the visible words breaks WCAG 2.5.3. The email button keeps
              one because its visible label is the address alone. */}
          <div className="hero-actions">
            <a
              className="button button-blue"
              href={whatsappUrlFor('general', locale)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconWhatsApp width={20} height={20} />
              {isAr ? 'كلّمنا على واتساب' : 'Message us on WhatsApp'}
            </a>
            <a
              className="button button-light"
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconFacebook width={20} height={20} />
              {isAr ? 'تابعنا على فيسبوك' : 'Follow us on Facebook'}
            </a>
            <a
              className="button button-light"
              href={CONTACT_EMAIL_HREF}
              aria-label={
                isAr ? `ابعتلنا إيميل على ${CONTACT_EMAIL}` : `Email us at ${CONTACT_EMAIL}`
              }
            >
              <IconMail width={20} height={20} />
              {/* The address is left-to-right in both languages, so it stays one
                  readable unit on the Arabic page instead of reversing. */}
              <bdi dir="ltr">{CONTACT_EMAIL}</bdi>
            </a>
          </div>
        </article>
      </section>
    </div>
  );
}
