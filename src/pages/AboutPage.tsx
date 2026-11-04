import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import aboutHero from '../../web/assets/about-hero.webp';
import './about-page.css';

export function AboutPage() {
  const { href, locale } = useLocale();
  const isAr = locale === 'ar';

  useEffect(() => {
    document.title = isAr ? 'من نحن | TKA Egypt' : 'About Us | TKA Egypt';
  }, [isAr]);

  return (
    <>
      {/* 1. HERO SECTION (Identical to web/pages.js hero() function) */}
      <section
        className="hero hero-about"
        style={{ '--hero-image': `url('${aboutHero}')` } as React.CSSProperties}
      >
        <div className="hero-shade" />
        <div className="hero-content wrap">
          <p className="eyebrow">
            <span />
            {isAr ? 'عن TKA EGYPT' : 'ABOUT TKA EGYPT'}
          </p>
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
              ? 'نجمع التعلم والتقنية معاً—لنساعد كل متعلم على تحويل الفضول إلى ثقة، والأفكار إلى عمل.'
              : 'We bring learning and technology together—helping every learner turn curiosity into confidence and ideas into action.'}
          </p>
          <div className="hero-actions">
            <Link className="button button-light" to={href('/programs')}>
              {isAr ? 'استكشف برامجنا' : 'Explore our programs'}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. WHO WE ARE */}
      <section className="section wrap about-story" aria-labelledby="about-who-title">
        <p className="eyebrow eyebrow-blue">
          <span />
          {isAr ? 'من نحن' : 'WHO WE ARE'}
        </p>
        <div>
          <h2 id="about-who-title">
            {isAr ? (
              <>
                ليس مجرد مركز لتعليم البرمجة..
                <br />
                بل بيئة تُدار بعقلية هندسية.
              </>
            ) : (
              <>
                Not just a programming school..
                <br />
                an environment run with an engineering mindset.
              </>
            )}
          </h2>
          <p className="intro-copy">
            {isAr
              ? 'منذ انطلاقتنا في عام ٢٠١٦، أخذنا على عاتقنا مسؤولية إعادة صياغة مفهوم تعليم التكنولوجيا. TKA-Egypt بيئة تعليمية متكاملة تقدم مسارات تعليمية متدرجة تلائم مختلف الفئات والمستويات.'
              : 'Since our launch in 2016, we have taken on the mission of redefining technology education. TKA-Egypt is an integrated learning environment offering graded pathways that fit every age group and level.'}
          </p>
          <p className="intro-copy">
            {isAr
              ? 'نُدرّب الأطفال والشباب والخريجين على البرمجة والذكاء الاصطناعي وعلوم البيانات، من خلال مناهج عالمية نوطّنها لتناسب العقول الشابة، وننقل المتعلم من مجرد «مستهلك» للألعاب والتطبيقات إلى «مبتكر» و«صانع» لها، عبر تأسيس قوي في علوم الحاسب والذكاء الاصطناعي والتفكير الحسابي.'
              : 'We train children, youth, and graduates in programming, artificial intelligence, and data science through world-class curricula we localize to fit young minds—moving every learner from playing games and apps to building them, on strong foundations in computer science, AI, and computational thinking.'}
          </p>
        </div>
      </section>

      {/* 3. VISION & MISSION */}
      <section className="section wrap" aria-labelledby="about-vm-title">
        <p className="eyebrow eyebrow-blue">
          <span />
          {isAr ? 'الرؤية والرسالة' : 'VISION & MISSION'}
        </p>
        <div>
          <h2 id="about-vm-title">
            {isAr ? 'رؤيتنا ورسالتنا.' : 'Our vision & mission.'}
          </h2>
          <div className="about-vm">
            <article className="program-card" aria-labelledby="about-vision-title">
              <h3 id="about-vision-title" className="about-vm-title">
                {isAr ? 'رؤيتنا' : 'Our Vision'}
                <span className="en">{isAr ? 'OUR VISION' : 'رؤيتنا'}</span>
              </h3>
              <p className="about-vm-copy">
                {isAr
                  ? 'أن نكون الوجهة الأولى والأكثر ثقة في مصر والوطن العربي لبناء العقول التقنية الشابة، وتمكين الكوادر القادرة على قيادة التحول الرقمي وصناعة التكنولوجيا، تماشيًا مع رؤية «مصر 2030».'
                  : 'To be the first and most trusted destination in Egypt and the Arab world for building young tech minds—enabling talent capable of leading the digital transformation, in line with Egypt Vision 2030.'}
              </p>
            </article>
            <article className="program-card" aria-labelledby="about-mission-title">
              <h3 id="about-mission-title" className="about-vm-title">
                {isAr ? 'رسالتنا' : 'Our Mission'}
                <span className="en">{isAr ? 'OUR MISSION' : 'رسالتنا'}</span>
              </h3>
              <p className="about-vm-copy">
                {isAr
                  ? 'توفير بيئة تعليمية تفاعلية ومبتكرة تعتمد على فلسفة الاستنتاج وحل المشكلات بدلًا من التلقين، وتطوير مهارات التفكير المنطقي والحسابي لدى المتعلمين، وتزويدهم بأدوات العصر الرقمي من خلال تدريب عملي عالي الجودة على أيدي نخبة من الخبراء والمهندسين، مع مسارات مخصصة للأطفال والشباب والخريجين.'
                  : 'To provide an interactive, innovative learning environment built on inference and problem-solving rather than rote teaching—developing logical and computational thinking, and equipping learners with the tools of the digital age through high-quality practical training led by experts and engineers, with dedicated pathways for children, youth, and graduates.'}
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 4. STRATEGIC OBJECTIVES */}
      <section className="section wrap about-page" aria-labelledby="about-objectives-title">
        <p className="eyebrow eyebrow-blue">
          <span />
          {isAr ? 'أهدافنا الاستراتيجية' : 'OUR OBJECTIVES'}
        </p>
        <div>
          <h2 id="about-objectives-title">
            {isAr ? 'أهدافنا الاستراتيجية.' : 'Our strategic objectives.'}
          </h2>
        </div>
        <div className="about-values">
          <article>
            <span>01</span>
            <h3>
              {isAr ? 'بناء العقلية الهندسية' : 'Building the engineering mindset'}
            </h3>
            <p>
              {isAr
                ? 'تدريب المتعلمين على تفكيك المشكلات المعقدة وحلها بخطوات منطقية متسلسلة (التفكير الحسابي).'
                : 'Training learners to break complex problems down and solve them through ordered logical steps (computational thinking).'}
            </p>
          </article>
          <article>
            <span>02</span>
            <h3>
              {isAr ? 'التمكين التقني المبكر والمتقدم' : 'Early and advanced technical empowerment'}
            </h3>
            <p>
              {isAr
                ? 'التأسيس السليم في لغات البرمجة وعلوم البيانات والذكاء الاصطناعي، وتهيئة الطلاب لمواكبة سوق العمل المستقبلي.'
                : 'Solid foundations in programming languages, data science, and AI—preparing students to keep pace with the future job market.'}
            </p>
          </article>
          <article>
            <span>03</span>
            <h3>
              {isAr ? 'الجودة والاعتمادية' : 'Quality & reliability'}
            </h3>
            <p>
              {isAr
                ? 'تقديم محتوى تعليمي يضاهي المناهج الجامعية العالمية (مثل فلسفة CS50)، مع تبسيطه ليناسب استيعاب كل فئة.'
                : 'Delivering educational content that rivals world-class university curricula (in the philosophy of CS50), simplified to fit each audience.'}
            </p>
          </article>
          <article>
            <span>04</span>
            <h3>
              {isAr ? 'اكتشاف المواهب ورعايتها' : 'Discovering & nurturing talent'}
            </h3>
            <p>
              {isAr
                ? 'توفير مسارات متخصصة للطلاب المتميزين ودعمهم لبناء «سابقة أعمال» حقيقية والمشاركة في المسابقات الدولية.'
                : 'Dedicated pathways for standout students—supporting them to build a real portfolio and compete in international contests.'}
            </p>
          </article>
          <article>
            <span>05</span>
            <h3>
              {isAr ? 'جسور إلى سوق العمل' : 'Bridges to the job market'}
            </h3>
            <p>
              {isAr
                ? 'برامج تطبيقية للشباب والخريجين تربط التعلم بالمشروعات الواقعية ومتطلبات سوق العمل الرقمي.'
                : 'Applied programs for youth and graduates that connect learning to real projects and the demands of the digital job market.'}
            </p>
          </article>
        </div>
      </section>

      {/* 5. CEO MESSAGE */}
      <section className="section wrap" aria-labelledby="about-ceo-title">
        <p className="eyebrow eyebrow-blue">
          <span />
          {isAr ? 'رسالة المدير التنفيذي' : 'CEO MESSAGE'}
        </p>
        <div>
          <h2 id="about-ceo-title">
            {isAr ? 'رسالة المدير التنفيذي.' : 'A message from our CEO.'}
          </h2>
        </div>
        <article className="about-ceo-card">
          {/* Portrait slot: replace the typographic placeholder with a real
              photo (same block, object-fit: cover) once the asset is provided. */}
          <div className="about-ceo-portrait" aria-hidden="true">
            <span className="about-ceo-mark">TKA-EGYPT</span>
            <span className="about-ceo-initial">
              {isAr ? 'إ' : 'E'}
            </span>
            <span className="about-ceo-since">
              {isAr ? 'منذ ٢٠١٦' : 'SINCE 2016'}
            </span>
          </div>
          <div>
            <blockquote className="about-ceo-quote">
              {isAr
                ? '«نحن لا نعلم أبناءكم البرمجة فحسب.. نحن نمنحهم لغة القيادة في عالم المستقبل.»'
                : '"We don\'t just teach your children to code—we give them the language of leadership in the world of tomorrow."'}
            </blockquote>
            <div className="about-ceo-body">
              <p>
                {isAr
                  ? 'بصفتي مهندسًا وأبًا، أدرك تمامًا أن الاستثمار الحقيقي ليس في ما نتركه لأبنائنا، بل في الأفكار والأدوات التي نزرعها في عقولهم. التكنولوجيا اليوم لم تعد مقتصرة على الشاشات أو الألعاب، بل أصبحت لغة العالم، والذكاء الاصطناعي هو أبجديتها الجديدة.'
                  : 'As an engineer and a parent, I know that the real investment is not what we leave our children, but the ideas and tools we plant in their minds. Technology is no longer just screens and games—it is the language of the world, and artificial intelligence is its new alphabet.'}
              </p>
              <p>
                {isAr
                  ? 'عندما أسسنا TKA-Egypt، لم يكن هدفنا إنشاء منصة تعليمية تقليدية، بل أطلقنا مشروعًا هندسيًا لصناعة العقول. نحن نرى في كل متعلم طاقةً إبداعية، ومهندسًا قادرًا على ابتكار حلول لأعقد المشكلات متى توفرت له البيئة الصحيحة والموجه المحترف. هدفنا هو وضع مفاتيح المستقبل بين أيدي أبنائنا من الأطفال والشباب والخريجين، ليكونوا قادة التغيير في عالم رقمي لا ينتظر المتأخرين. دعونا نصنع المستقبل معًا، خطوة بخطوة، وكودًا بكود.'
                  : 'When we founded TKA-Egypt, the goal was never to build a conventional learning platform—we launched an engineering project for building minds. We see in every learner a creative energy, an engineer capable of designing solutions to the hardest problems once given the right environment and a professional mentor. Our aim is to put the keys of the future in the hands of our children—kids, teens, and graduates—so they lead change in a digital world that waits for no one. Let\'s build the future together, step by step, and one line of code at a time.'}
              </p>
            </div>
            <div className="about-ceo-sign">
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
        </article>
      </section>

      {/* 6. CALLOUT */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <p className="eyebrow">
            <span />
            {isAr ? 'تعلّم مع TKA EGYPT' : 'LEARN WITH TKA'}
          </p>
          <h2>
            {isAr
              ? 'استكشف مسارات التعلم.'
              : 'Explore the learning pathways.'}
          </h2>
          <Link className="button button-light" to={href('/programs')}>
            {isAr ? 'عرض البرامج' : 'View programs'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
