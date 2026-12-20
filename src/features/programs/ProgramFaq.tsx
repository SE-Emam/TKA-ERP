/**
 * Programme FAQ (P1 item 3, owner-approved 2026-12-16).
 *
 * Every answer below is drawn from copy the site already publishes on that
 * programme's own page: the level structure, the weekly hours, the assessment
 * and progression rule, the tools per level, the final outcomes. Nothing is
 * added: no prices, no promises, no age band that the owner has not confirmed.
 * Tech English carries the 7 to 18 band the owner confirmed on 2026-12-19, read
 * from the same two numbers the registration form and the database use.
 *
 * Built only from existing site classes — the section eyebrow, the heading and
 * the .about-values grid the programme pages already use for grouped points —
 * so no new component enters the design system.
 */

// One home for the band: the registration form checks it and the database
// carries it, so the answer here cannot drift from what the form accepts.
import { MAX_AGE, MIN_AGE } from '../placement-test/placementForm';

export type FaqEntry = { question: string; answer: string };

const FAQ: Record<string, Record<'ar' | 'en', FaqEntry[]>> = {
  'tech-makers': {
    ar: [
      {
        question: 'البرنامج ده لمين؟',
        answer:
          'للأطفال والناشئين من 8 إلى 16 سنة، مقسّمين على ثلاث مسارات: Explorers من 8 إلى 10 سنوات، وBuilders من 11 إلى 13 سنة، وInnovators من 14 إلى 16 سنة.',
      },
      {
        question: 'المسار بيتكوّن من كام مستوى؟',
        answer: 'داخل كل مسار أربعة مستويات، مدة كل مستوى 3 شهور.',
      },
      {
        question: 'الطالب بيدرس إيه في كل مستوى؟',
        answer:
          'المستوى الأول Scratch مع Canva، والتاني App Inventor مع الذكاء الاصطناعي، والتالت Python، والرابع Web مع AI Agents وأمن المعلومات. وفي كل مستوى أدوات إضافية.',
      },
      {
        question: 'كام ساعة في الأسبوع؟',
        answer: 'ساعتان أسبوعيًا، في حصة واحدة أو حصتين حسب استيعاب المجموعة.',
      },
      {
        question: 'الطالب بينتقل للمستوى اللي بعده إزاي؟',
        answer:
          'بالانتقال بالتقييم ومشروع التخرج، مش بالمدة. المستوى ممكن يمتد لحد الاستيعاب الكامل.',
      },
      {
        question: 'ولي الأمر بيتابع إيه؟',
        answer:
          'تقارير تقييم مستمرة تصل لولي الأمر. وقبل الالتحاق، بيتحدد قبول الطالب ومساره ومستوى البداية بعد تقييم مبدئي لمستواه المعرفي والإدراكي.',
      },
    ],
    en: [
      {
        question: 'Who is the programme for?',
        answer:
          'Children and teens aged 8 to 16, in three tracks: Explorers 8–10, Builders 11–13 and Innovators 14–16.',
      },
      {
        question: 'How many levels are in a track?',
        answer: 'Every track has four levels, three months each.',
      },
      {
        question: 'What does the student study in each level?',
        answer:
          'Level 1 is Scratch with Canva, level 2 is App Inventor with AI, level 3 is Python, and level 4 is Web with AI Agents and information security. Each level adds extra tools.',
      },
      {
        question: 'How many hours a week?',
        answer: 'Two hours a week, in one session or two, depending on how the group absorbs it.',
      },
      {
        question: 'How does the student move to the next level?',
        answer:
          'By evaluation and the graduation project, not by duration. A level may extend until full absorption.',
      },
      {
        question: 'What does the guardian follow?',
        answer:
          'Continuous evaluation reports reach the guardian. Before admission, the student’s acceptance, track and starting level are set after an initial assessment of their knowledge and cognitive level.',
      },
    ],
  },
  'techno-math': {
    ar: [
      {
        question: 'البرنامج ده لمين؟',
        answer: 'للأعمار من 7 إلى 14 سنة.',
      },
      {
        question: 'كام مستوى ومدة كل مستوى قد إيه؟',
        answer: 'أربعة مستويات، مدة كل مستوى 3 شهور، والبرنامج ممتد لمدة عام كامل.',
      },
      {
        question: 'إيه هدف البرنامج؟',
        answer:
          'تطوير مهارات الحساب الذهني بأسلوب علمي متدرّج، يبدأ من استخدام العداد (Abacus) ويوصل للتخيل الذهني والحساب السريع المتقدم.',
      },
      {
        question: 'إيه المهارات اللي بتتطوّر؟',
        answer:
          'تنمية الحساب الذهني السريع، وتقوية التركيز والانتباه، وسرعة معالجة المعلومات، وبناء أساس رياضي قوي، وزيادة الثقة في حل المسائل.',
      },
      {
        question: 'الطالب محتاج أدوات في المستويات؟',
        answer:
          'المستوى الأول بيستخدم العداد كأداة بصرية لفهم الأرقام، والمستوى التاني بيحوّل العداد لصورة ذهنية داخل عقل الطالب بدون أدوات فعلية، وبعدها بيتم الحساب ذهنيًا.',
      },
      {
        question: 'المستوى الرابع بيوصل لإيه؟',
        answer:
          'مرحلة الاحتراف الذهني: حل مسائل مركبة بسرعة عالية جدًا، وتطوير التفكير المنطقي.',
      },
    ],
    en: [
      {
        question: 'Who is the programme for?',
        answer: 'Ages 7 to 14.',
      },
      {
        question: 'How many levels, and how long is each?',
        answer: 'Four levels, three months each, across a full year.',
      },
      {
        question: 'What is the programme’s goal?',
        answer:
          'Developing mental arithmetic through progressive scientific methods, starting with the abacus and reaching mental imagery and advanced rapid calculation.',
      },
      {
        question: 'Which skills develop?',
        answer:
          'Fast mental arithmetic, stronger focus and attention, faster information processing, a solid mathematical foundation, and more confidence in solving problems.',
      },
      {
        question: 'Does the student need tools during the levels?',
        answer:
          'Level 1 uses the abacus as a visual tool for understanding numbers. Level 2 turns the abacus into a mental picture with no physical tool, and calculation continues mentally.',
      },
      {
        question: 'Where does level four end up?',
        answer:
          'Mental mastery: solving compound problems at very high speed, and developing logical thinking.',
      },
    ],
  },
  'tech-english': {
    ar: [
      {
        question: 'البرنامج من كام سنة؟',
        answer: `من ${MIN_AGE} إلى ${MAX_AGE} سنة.`,
      },
      {
        question: 'البرنامج ده لمين؟',
        answer:
          'للطلاب والشباب المهتمين بالتكنولوجيا اللي عايزين يطوّروا إنجليزي تقنية تأهلهم للدراسة والمشروعات وسوق العمل.',
      },
      {
        question: 'المستويات من كام لكام؟',
        answer:
          'من A1 إلى B2 وفق الإطار الأوروبي المرجعي للغات (CEFR)، أربعة مستويات، ومدة كل مستوى 3 شهور، والبرنامج 12 شهرًا.',
      },
      {
        question: 'في تقييم قبل الالتحاق؟',
        answer:
          'أيوه، المتقدم بيخضع لتقييم مبدئي لتحديد مستواه اللغوي، والمستوى المناسب للالتحاق بيتحدد بناءً على نتيجة التقييم.',
      },
      {
        question: 'إزاي الطالب بينتقل للمستوى اللي بعده؟',
        answer: 'باجتياز تقييم نهاية المستوى والالتزام بالحضور.',
      },
      {
        question: 'إيه اللي بيخرج بيه الطالب؟',
        answer:
          'التحدث بثقة في المواقف اليومية والتقنية، والتعلم من مصادر تقنية أجنبية، وفهم مصطلحات البرمجة والذكاء الاصطناعي، وتقديم أفكاره ومشاريعه بالإنجليزية.',
      },
      {
        question: 'إيه شكل التقييم داخل المستوى؟',
        answer:
          'تقييم داخل المستوى عبر الأنشطة والمشروعات، وتقييم في نهاية المستوى باختبار ومشروع لتحديد جاهزية الطالب للانتقال.',
      },
    ],
    en: [
      {
        question: 'What ages does the programme take?',
        answer: `Ages ${MIN_AGE} to ${MAX_AGE}.`,
      },
      {
        question: 'Who is the programme for?',
        answer:
          'Students and young people interested in technology who want to build technical English that prepares them for study, projects and the job market.',
      },
      {
        question: 'Which levels does it cover?',
        answer:
          'From A1 to B2 on the CEFR framework: four levels, three months each, across 12 months.',
      },
      {
        question: 'Is there an assessment before joining?',
        answer:
          'Yes. The applicant takes an initial assessment to determine their language level, and the right level is set from that result.',
      },
      {
        question: 'How does the student move to the next level?',
        answer: 'By passing the end-of-level assessment and keeping to attendance.',
      },
      {
        question: 'What does the student come out with?',
        answer:
          'Speaking with confidence in daily and technical situations, learning from foreign technical sources, understanding programming and AI terminology, and presenting their ideas and projects in English.',
      },
      {
        question: 'What does assessment look like inside a level?',
        answer:
          'In-level assessment through activities and projects, then an end-of-level test and project that confirm readiness to progress.',
      },
    ],
  },
};

export function ProgramFaq({
  programId,
  locale,
}: {
  programId: 'tech-makers' | 'techno-math' | 'tech-english';
  locale: 'ar' | 'en';
}) {
  const isAr = locale === 'ar';
  const items = FAQ[programId][locale];
  return (
    <section className="section wrap">
      <h2>{isAr ? 'أسئلة بتتكرر عن البرنامج.' : 'Questions we hear about the programme.'}</h2>
      {/*
        auto-fit with a 260px floor instead of the grid's fixed three columns:
        a long answer must never widen its own track and push the row past the
        section, which is what a bare repeat(3,1fr) does once the text is long.
        It falls to two columns and then one on its own, so the phone layout
        needs no extra rule.
      */}
      <div
        className="about-values"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}
      >
        {items.map((item) => (
          <article key={item.question}>
            <h3>{item.question}</h3>
            <p>{item.answer}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
