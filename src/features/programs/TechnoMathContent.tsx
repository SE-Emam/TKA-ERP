import { Link } from 'react-router-dom';
import '../../styles/techno-math.css';
import { ProgramFaq } from './ProgramFaq';
import { EndOfLevelBox } from '../../app/publicPages';

/**
 * Techno Math program page.
 *
 * Every line of copy below is the owner's own text (Nov 2026): the program
 * overview, its six goals, and the four training levels with their goals,
 * outcomes and durations. The English column is a faithful translation of the
 * same sentences, not additional marketing copy. No emoji: the four levels
 * are distinguished by the colour of their badge.
 */

interface Level {
  label: string;
  title: string;
  description: string;
  goals: string[];
  outcomes: string[];
  duration: string;
}

const LEVELS: Record<'ar' | 'en', Level[]> = {
  ar: [
    {
      label: 'المستوى الأول',
      title: 'أساسيات العدّاد (Abacus Foundation)',
      description: 'تعليم الطالب أساسيات استخدام العداد كأداة بصرية لفهم الأرقام والعمليات الحسابية.',
      goals: ['التعرف على الأرقام', 'استخدام العداد', 'الجمع والطرح البسيط'],
      outcomes: ['فهم بصري للأرقام', 'إجراء عمليات حسابية بسيطة'],
      duration: '3 شهور',
    },
    {
      label: 'المستوى الثاني',
      title: 'الانتقال إلى التخيل',
      description: 'تحويل استخدام العداد إلى صورة ذهنية داخل عقل الطالب بدون أدوات فعلية.',
      goals: ['تدريب الذاكرة البصرية', 'تصور العداد ذهنياً', 'تنفيذ عمليات أسرع'],
      outcomes: ['حساب ذهني بسيط بدون أدوات', 'تحسين التركيز العقلي'],
      duration: '3 شهور',
    },
    {
      label: 'المستوى الثالث',
      title: 'السرعة الذهنية',
      description: 'تطوير سرعة الأداء في العمليات الحسابية باستخدام العقل فقط.',
      goals: ['تسريع العمليات الحسابية', 'الجمع والطرح والضرب السريع', 'تقليل الاعتماد على الورق'],
      outcomes: ['سرعة عالية في الحساب', 'دقة في النتائج'],
      duration: '3 شهور',
    },
    {
      label: 'المستوى الرابع',
      title: 'الاحتراف الذهني',
      description: 'مرحلة متقدمة لتطوير مهارات الحساب الذهني الاحترافي وحل المسائل المعقدة بسرعة عالية جدًا.',
      goals: ['حل مسائل مركبة بسرعة', 'تطوير التفكير المنطقي', 'الوصول لسرعة ذهنية عالية جدًا'],
      outcomes: ['مستوى احترافي في الحساب الذهني', 'قدرة على حل مسائل خلال ثواني'],
      duration: '3 شهور',
    },
  ],
  en: [
    {
      label: 'Level One',
      title: 'Abacus Foundation',
      description: 'Teaching the student the basics of using the abacus as a visual tool for understanding numbers and arithmetic operations.',
      goals: ['Recognising numbers', 'Using the abacus', 'Simple addition and subtraction'],
      outcomes: ['Visual understanding of numbers', 'Carrying out simple calculations'],
      duration: '3 months',
    },
    {
      label: 'Level Two',
      title: 'Moving to mental imagery',
      description: 'Turning the use of the abacus into a mental picture inside the student’s mind, without any physical tool.',
      goals: ['Training visual memory', 'Visualising the abacus mentally', 'Performing operations faster'],
      outcomes: ['Simple mental calculation without tools', 'Improved mental focus'],
      duration: '3 months',
    },
    {
      label: 'Level Three',
      title: 'Mental speed',
      description: 'Developing the speed of arithmetic performance using the mind alone.',
      goals: ['Speeding up arithmetic operations', 'Fast addition, subtraction and multiplication', 'Reducing reliance on paper'],
      outcomes: ['High calculation speed', 'Accuracy in results'],
      duration: '3 months',
    },
    {
      label: 'Level Four',
      title: 'Mental mastery',
      description: 'An advanced stage developing professional mental arithmetic skills and solving complex problems at very high speed.',
      goals: ['Solving compound problems quickly', 'Developing logical thinking', 'Reaching very high mental speed'],
      outcomes: ['Professional level in mental arithmetic', 'Ability to solve problems within seconds'],
      duration: '3 months',
    },
  ],
};

const OVERVIEW = {
  ar: 'برنامج تدريبي ممتد لمدة عام كامل يهدف إلى تطوير مهارات الحساب الذهني لدى الطلاب باستخدام أساليب علمية متدرجة تبدأ من استخدام العداد (Abacus) وصولًا إلى التخيل الذهني والحساب السريع المتقدم، مما يعزز التركيز، سرعة البديهة، والقدرات العقلية.',
  en: 'A full-year training program designed to develop students’ mental arithmetic skills through progressive scientific methods, starting with the abacus and moving to mental imagery and advanced rapid calculation, strengthening focus, quick reflexes, and mental ability.',
};

const GOALS: Record<'ar' | 'en', string[]> = {
  ar: [
    'تنمية مهارات الحساب الذهني السريع',
    'تعزيز التركيز والانتباه العقلي',
    'تطوير سرعة معالجة المعلومات',
    'بناء أساس رياضي قوي للطلاب',
    'تدريب الدماغ على التخيل الحسابي',
    'رفع مستوى الثقة في حل المسائل',
  ],
  en: [
    'Developing fast mental arithmetic skills',
    'Strengthening focus and mental attention',
    'Developing information processing speed',
    'Building a strong mathematical foundation for students',
    'Training the brain in mental calculation and visualisation',
    'Raising confidence in solving problems',
  ],
};

export function TechnoMathContent({
  locale,
  href,
}: {
  locale: 'ar' | 'en';
  href: (to: string) => string;
}) {
  const isAr = locale === 'ar';
  const levels = LEVELS[locale];

  return (
    <>
      {/* Overview */}
      <section className="section wrap program-detail">
        <div>
          <p className="eyebrow eyebrow-blue">
            <span /> {isAr ? 'عن هذا المسار' : 'ABOUT THIS PATHWAY'}
          </p>
          <h2>{isAr ? 'الوصف' : 'Overview'}</h2>
          <p className="intro-copy">{OVERVIEW[locale]}</p>
          <p className="tm-age">
            <span className="tm-age-label">{isAr ? 'الفئة العمرية' : 'Age range'}</span>
            <span className="tm-age-value">{isAr ? 'من 7 سنوات إلى 14 سنة' : 'From 7 to 14 years'}</span>
          </p>
        </div>
      </section>

      {/* Program goals */}
      <section className="section wrap">
        <div className="tm-goals-head">
          <h2>{isAr ? 'أهداف البرنامج' : 'Program goals'}</h2>
        </div>
        <ul className="tm-goals">
          {GOALS[locale].map((goal, index) => (
            <li key={goal}>
              <span className="tm-goal-index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="tm-goal-text">{goal}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Training path: four levels */}
      <section className="section program-section">
        <div className="wrap section-heading">
          <div>
            <p className="eyebrow eyebrow-blue">
              <span /> {isAr ? 'المسار التدريبي' : 'THE TRAINING PATH'}
            </p>
            <h2>{isAr ? 'أربعة مستويات خلال عام' : 'Four levels across one year'}</h2>
          </div>
        </div>

        <div className="tm-levels wrap">
          {levels.map((level) => (
            <article className="tm-level" key={level.label}>
              <header className="tm-level-head">
                <p className="eyebrow eyebrow-blue">
                  <span /> {level.label}
                </p>
                <h3>{level.title}</h3>
                <span className="tm-level-duration">
                  {isAr ? 'المدة' : 'Duration'}: {level.duration}
                </span>
              </header>

              <p className="tm-level-description">{level.description}</p>

              <div className="tm-level-block">
                <h4>{isAr ? 'الأهداف' : 'Goals'}</h4>
                <ul>
                  {level.goals.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="tm-level-block tm-level-outcomes">
                <h4>{isAr ? 'المخرجات' : 'Outcomes'}</h4>
                <ul>
                  {level.outcomes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Total duration */}
      <section className="section wrap tm-total">
        <div>
          <p className="eyebrow eyebrow-blue">
            <span /> {isAr ? 'إجمالي مدة البرنامج' : 'TOTAL PROGRAM DURATION'}
          </p>
          <h2>{isAr ? '12 شهر (عام كامل)' : '12 months (a full year)'}</h2>
        </div>
      </section>

      <EndOfLevelBox programId="techno-math" locale={locale} />

      <ProgramFaq programId="techno-math" locale={locale} />

      {/* Closing call to action */}
      <section className="section callout">
        <div className="wrap callout-inner">
          <h2>{isAr ? 'جاهز لتبدأ برنامج تكنو ماث؟' : 'Ready to start Techno Math?'}</h2>
          <Link className="button button-light" to={href('/admissions?program=techno-math')}>
            {isAr ? 'ابدأ التسجيل' : 'Start registration'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
