// The public placement test: register, sit the test, read the result.
//
// Owner-approved flow (2026-12-18): full triple name, phone/WhatsApp and email,
// then a readiness modal that says the questions are timed and cannot be
// revisited, then one question at a time, then the result with the level, the
// graph and the pass percentage, then the certificate and the course
// registration — each shown only when the result earns it.
//
// Everything that could be cheated lives on the server: the answer key, the
// position and the clock. This component only draws what it is given.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { useModalTrap } from '../../hooks/useModalTrap';
import { StatusPanel } from '../../components/shared/StatusPanel';
import {
  LEVEL_NAMES,
  MAX_AGE,
  MIN_AGE,
  PASS_MARK_PERCENT,
  SECTION_NAMES,
  startTest,
  submitAnswer,
  type Question,
  type TestResult,
} from './placementTestApi';
import { checkPlacementFormAll, type PlacementFormProblem } from './placementForm';
import { humanMessage } from '../../lib/humanMessage';
import './placement-test.css';

type Phase = 'intro' | 'running' | 'result';

const FAILURE_TEXT = {
  unavailable: {
    ar: 'الخدمة غير متاحة الآن. حاول بعد قليل.',
    en: 'The service is unavailable right now. Please try again shortly.',
  },
  refused: {
    ar: 'تعذّر قبول الطلب. راجع البيانات وحاول مرة أخرى.',
    en: 'That request was refused. Check the details and try again.',
  },
  throttled: {
    ar: 'تم بدء اختبارات كثيرة من نفس الاتصال. جرّب بعد ساعة.',
    en: 'Too many tests were started from this connection. Try again in an hour.',
  },
  notfound: { ar: 'لم يتم العثور على المحاولة.', en: 'That attempt was not found.' },
  network: { ar: 'تعذّر الاتصال بالخدمة.', en: 'Could not reach the service.' },
} as const;

export function PlacementTestPage() {
  const { locale, href } = useLocale();
  const isAr = locale === 'ar';

  const [phase, setPhase] = useState<Phase>('intro');
  const [form, setForm] = useState({ name: '', phone: '', email: '', age: '' });
  const [consent, setConsent] = useState(false);
  const [formProblems, setFormProblems] = useState<PlacementFormProblem[]>([]);
  // Every field can show its own message at the same time; this finds the one
  // that belongs to the field being rendered.
  const problemFor = (field: PlacementFormProblem['field']) =>
    formProblems.find((problem) => problem.field === field) ?? null;
  const [readyOpen, setReadyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [outcome, setOutcome] = useState<{ result: TestResult; code: string | null } | null>(null);

  const itemStartedAt = useRef(0);
  const submitting = useRef(false);
  const submitRef = useRef<(timedOut: boolean) => void>(() => {});

  useEffect(() => {
    document.title = isAr ? 'اختبار تحديد المستوى | TKA Egypt' : 'English placement test | TKA Egypt';
  }, [isAr]);

  const readyModal = useModalTrap(readyOpen, () => setReadyOpen(false));

  const failText = useCallback(
    (reason: keyof typeof FAILURE_TEXT) => (isAr ? FAILURE_TEXT[reason].ar : FAILURE_TEXT[reason].en),
    [isAr],
  );

  // One clock per question. When it reaches zero the question is submitted as it
  // stands, which is the rule the readiness modal promises.
  useEffect(() => {
    if (phase !== 'running' || !question) return;
    itemStartedAt.current = Date.now();
    setRemaining(question.seconds);
    const timer = window.setInterval(() => {
      const left = question.seconds - Math.floor((Date.now() - itemStartedAt.current) / 1000);
      setRemaining(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(timer);
        submitRef.current(true);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, question]);

  const submit = useCallback(
    async (timedOut: boolean) => {
      if (!question || !attemptId || submitting.current) return;
      submitting.current = true;
      setNotice(null);
      const elapsed = Date.now() - itemStartedAt.current;
      const response = await submitAnswer({
        attemptId,
        position: question.position,
        itemId: question.item.id,
        chosen,
        elapsedMs: elapsed,
      });
      submitting.current = false;

      if (!response.ok) {
        setNotice(failText(response.reason));
        return;
      }
      if (response.value.kind === 'question') {
        setQuestion(response.value.question);
        setChosen(null);
        return;
      }
      setOutcome({ result: response.value.result, code: response.value.certificateCode });
      setPhase('result');
    },
    [attemptId, chosen, failText, question],
  );

  submitRef.current = (timedOut: boolean) => {
    void submit(timedOut);
  };

  function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    const problems = checkPlacementFormAll(form, consent, locale, humanMessage);
    setFormProblems(problems);
    if (problems.length === 0) setReadyOpen(true);
  }

  // A message stays under its field until that field is edited, so the person
  // sees it clear the moment they act on it.
  function setField(field: 'name' | 'phone' | 'email' | 'age', value: string) {
    setForm({ ...form, [field]: value });
    setFormProblems((current) => current.filter((problem) => problem.field !== field));
  }

  async function begin() {
    const problems = checkPlacementFormAll(form, consent, locale, humanMessage);
    if (problems.length > 0) {
      setFormProblems(problems);
      setReadyOpen(false);
      return;
    }
    setBusy(true);
    setNotice(null);
    const response = await startTest({
      name: form.name.trim().replace(/\s+/g, ' '),
      phone: form.phone.trim(),
      email: form.email.trim(),
      age: Number(form.age),
      locale,
    });
    setBusy(false);
    setReadyOpen(false);
    if (!response.ok) {
      setNotice(failText(response.reason));
      return;
    }
    setAttemptId(response.value.attemptId);
    setQuestion(response.value.question);
    setChosen(null);
    setPhase('running');
  }

  function restart() {
    setPhase('intro');
    setAttemptId(null);
    setQuestion(null);
    setOutcome(null);
    setChosen(null);
    setNotice(null);
  }

  return (
    <div className="pt-root">
      <section className="page-banner pt-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span />
            {isAr ? 'تك إنجلش · من ٧ إلى ١٨ سنة' : 'Tech English · ages 7 to 18'}
          </p>
          <h1>{isAr ? 'اختبار تحديد المستوى' : 'English placement test'}</h1>
          <p>
            {isAr
              ? 'اختبار مجاني يحدد مستواك في الإنجليزية التقنية على مقياس A1 إلى B2، ويعطيك المستوى اللي تبدأ منه، وشهادة بالمستوى اللي حققته.'
              : 'A free test that places you on the A1 to B2 scale used by Tech English, shows the level you would start at, and certifies the level you demonstrated.'}
          </p>
        </div>
      </section>

      {phase === 'intro' && (
        <section className="section wrap pt-layout">
          <div className="pt-intro">
            <h2>{isAr ? 'إزاي الاختبار بيمشي؟' : 'How the test works'}</h2>
            <ol className="pt-steps">
              <li>{isAr ? '٢٠ سؤالًا، سؤال واحد في كل شاشة.' : '20 questions, one per screen.'}</li>
              <li>
                {isAr
                  ? 'لكل سؤال وقته: ٤٥ ثانية للمجموعة الأصغر (من ٧ إلى ١١ سنة) و٦٠ ثانية للأكبر (من ١٢ إلى ١٨)، والاختبار كله ٢٠ دقيقة.'
                  : 'Each question is timed: 45 seconds for ages 7-11, 60 for ages 12-18, and 20 minutes for the whole test.'}
              </li>
              <li>{isAr ? 'مافيش رجوع لسؤال سابق، فاقرأ السؤال قبل ما تختار.' : 'No going back to a previous question, so read before you choose.'}</li>
              <li>
                {isAr
                  ? 'النتيجة تظهر فورًا بعد آخر سؤال: مستواك ونسبة التخطي.'
                  : 'The result appears the moment the last question is answered: your level and the pass percentage.'}
              </li>
              <li>
                {isAr
                  ? 'الشهادة تظهر لو حققت مستوى، والتسجيل في الكورس يظهر لو النتيجة بتقول إنك محتاجه.'
                  : 'The certificate appears if you achieved a level; course registration appears if the result says you still need the course.'}
              </li>
            </ol>
            <p className="pt-note">
              {isAr
                ? 'العمر بيحدد المجموعة فقط، والمستوى بيجي من نتيجتك، فممكن طالب ١٠ سنين يطلع أعلى من طالب ١٨.'
                : 'Age only decides the group. The level comes from your answers, so a 10-year-old can place above an 18-year-old.'}
            </p>
          </div>

          <form className="panel-form pt-form" onSubmit={onFormSubmit} noValidate>
            <h2 className="pt-form-title">{isAr ? 'بياناتك قبل البدء' : 'Your details'}</h2>

            <label>
              {isAr ? 'الاسم ثلاثي' : 'Full name, all three parts'}
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                autoComplete="name"
                required
                maxLength={80}
                aria-invalid={problemFor('name') !== null || undefined}
                aria-describedby={problemFor('name') ? 'pt-name-error' : undefined}
              />
              {problemFor('name') && (
                <p className="form-message is-error" id="pt-name-error" role="alert">
                  {problemFor('name')?.message}
                </p>
              )}
            </label>

            <label>
              {isAr ? 'رقم الهاتف / واتساب' : 'Phone / WhatsApp'}
              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={(event) => setField('phone', event.target.value)}
                autoComplete="tel"
                inputMode="tel"
                placeholder="+20 10 0000 0000"
                required
                dir="ltr"
                aria-invalid={problemFor('phone') !== null || undefined}
                aria-describedby={problemFor('phone') ? 'pt-phone-error' : undefined}
              />
              {problemFor('phone') && (
                <p className="form-message is-error" id="pt-phone-error" role="alert">
                  {problemFor('phone')?.message}
                </p>
              )}
            </label>

            <label>
              {isAr ? 'البريد الإلكتروني' : 'Email'}
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={(event) => setField('email', event.target.value)}
                autoComplete="email"
                required
                dir="ltr"
                aria-invalid={problemFor('email') !== null || undefined}
                aria-describedby={problemFor('email') ? 'pt-email-error' : undefined}
              />
              {problemFor('email') && (
                <p className="form-message is-error" id="pt-email-error" role="alert">
                  {problemFor('email')?.message}
                </p>
              )}
            </label>

            <label>
              {isAr ? 'العمر' : 'Age'}
              <select
                name="age"
                value={form.age}
                onChange={(event) => setField('age', event.target.value)}
                required
                aria-invalid={problemFor('age') !== null || undefined}
                aria-describedby={problemFor('age') ? 'pt-age-error' : undefined}
              >
                <option value="">{isAr ? 'اختر العمر' : 'Choose an age'}</option>
                {Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, index) => MIN_AGE + index).map((age) => (
                  <option key={age} value={age}>
                    {age}
                  </option>
                ))}
              </select>
              {problemFor('age') && (
                <p className="form-message is-error" id="pt-age-error" role="alert">
                  {problemFor('age')?.message}
                </p>
              )}
            </label>

            <label className="pt-consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => {
                  setConsent(event.target.checked);
                  setFormProblems((current) => current.filter((problem) => problem.field !== 'consent'));
                }}
                aria-invalid={problemFor('consent') !== null || undefined}
                aria-describedby={problemFor('consent') ? 'pt-consent-error' : undefined}
              />
              <span>
                {isAr
                  ? 'أوافق بصفتي ولي الأمر على استخدام الاسم ورقم الهاتف والبريد للتواصل بشأن نتيجة الاختبار والتسجيل.'
                  : 'As the guardian, I agree to the name, phone and email being used to contact us about the result and registration.'}
              </span>
            </label>

            {problemFor('consent') && (
              <p className="form-message is-error" id="pt-consent-error" role="alert">
                {problemFor('consent')?.message}
              </p>
            )}
            {notice && <StatusPanel kind="error" message={notice} />}

            <button className="button button-blue" type="submit" disabled={busy}>
              {isAr ? 'ابدأ الاختبار' : 'Start the test'} <span aria-hidden="true">→</span>
            </button>
            <p className="form-footnote">
              {isAr ? 'الاختبار مجاني ولا يحتاج حسابًا. ' : 'The test is free and needs no account. '}
              <Link to={href('/privacy')}>{isAr ? 'سياسة الخصوصية' : 'Privacy policy'}</Link>
            </p>
          </form>
        </section>
      )}

      {readyOpen && (
        <div className="pt-overlay" onClick={(event) => event.target === event.currentTarget && setReadyOpen(false)}>
          <div className="pt-modal" role="dialog" aria-modal="true" aria-labelledby="pt-ready-title" ref={readyModal.dialogRef}>
            <h2 id="pt-ready-title">{isAr ? 'جاهز تبدأ الآن؟' : 'Ready to start now?'}</h2>
            <p>
              {isAr
                ? 'الأسئلة لها وقت محدد، ولا يمكن الرجوع إلى سؤال سابق، فاختر وقتًا هادئًا واقرأ كل سؤال قبل الإجابة.'
                : 'The questions are timed and you cannot go back to a previous one, so pick a quiet moment and read each question before you answer.'}
            </p>
            <div className="pt-modal-actions">
              <button className="button button-blue" type="button" onClick={() => void begin()} disabled={busy}>
                {busy ? (isAr ? 'جارٍ البدء…' : 'Starting…') : isAr ? 'ابدأ' : 'Start'}
              </button>
              <button className="button pt-ghost" type="button" onClick={() => setReadyOpen(false)} disabled={busy}>
                {isAr ? 'بعدين' : 'Not now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'running' && question && (
        <section className="section wrap pt-run" aria-live="polite">
          <div className="pt-run-head">
            <p className="pt-progress-text">
              {isAr
                ? `السؤال ${question.position + 1} من ${question.total}`
                : `Question ${question.position + 1} of ${question.total}`}
            </p>
            <p className={`pt-clock${remaining <= 10 ? ' is-low' : ''}`} dir="ltr">
              {String(Math.max(0, remaining)).padStart(2, '0')}s
            </p>
          </div>
          <div className="pt-progress" aria-hidden="true">
            <span style={{ width: `${((question.position + 1) / question.total) * 100}%` }} />
          </div>

          <article className="pt-card">
            {question.item.text && (
              <div className="pt-reading" dir="ltr">
                <h3>{question.item.text.title}</h3>
                <p>{question.item.text.body}</p>
              </div>
            )}
            <fieldset className="pt-question">
              <legend dir="ltr">{question.item.prompt}</legend>
              {question.item.options.map((option, index) => (
                <label key={`${question.item.id}-${index}`} className={`pt-option${chosen === index ? ' is-chosen' : ''}`}>
                  <input
                    type="radio"
                    name={`pt-${question.item.id}`}
                    checked={chosen === index}
                    onChange={() => setChosen(index)}
                  />
                  <span className="pt-option-text">
                    <bdi dir="ltr">{option}</bdi>
                  </span>
                </label>
              ))}
            </fieldset>

            {notice && <StatusPanel kind="error" message={notice} />}

            <div className="pt-run-actions">
              <button
                className="button button-blue"
                type="button"
                onClick={() => void submit(false)}
                disabled={chosen === null}
              >
                {isAr ? 'التالي' : 'Next'} <span aria-hidden="true">→</span>
              </button>
              <span className="pt-run-hint">
                {isAr ? 'لو الوقت خلص، السؤال يتحسب بدون إجابة.' : 'If the timer runs out, the question counts as unanswered.'}
              </span>
            </div>
          </article>
        </section>
      )}

      {phase === 'result' && outcome && (
        <ResultView
          isAr={isAr}
          result={outcome.result}
          certificateCode={outcome.code}
          href={href}
          onRestart={restart}
        />
      )}
    </div>
  );
}

function ResultView({
  isAr,
  result,
  certificateCode,
  href,
  onRestart,
}: {
  isAr: boolean;
  result: TestResult;
  certificateCode: string | null;
  href: (path: string) => string;
  onRestart: () => void;
}) {
  const level = result.achieved === 'pre-a1' ? null : LEVEL_NAMES[result.achieved];
  return (
    <section className="section wrap pt-result">
      <div className="pt-result-head">
        <p className="eyebrow">
          <span />
          {isAr ? 'نتيجتك' : 'Your result'}
        </p>
        <h2>
          {result.achieved === 'pre-a1'
            ? isAr
              ? 'محتاج تبدأ من التأسيس'
              : 'You would start from the foundation'
            : isAr
              ? `مستواك: ${level?.ar}`
              : `Your level: ${level?.en}`}
        </h2>
        <p className="pt-score">
          <strong dir="ltr">{result.scorePercent}%</strong>{' '}
          {isAr ? 'في الاختبار كله' : 'across the whole test'}
        </p>
        {/* The score above is a weighted total and nothing is decided by it.
            What decides the level is the ladder: a level counts when enough of
            its own questions were right. Saying only "pass mark 60%" beside the
            total told a family they had failed, and then the page handed them a
            certificate. */}
        <p className="pt-note">
          {isAr
            ? `كل مستوى بيتقيّم لوحده: المستوى بيتحسب لما ${PASS_MARK_PERCENT}% من أسئلته على الأقل تكون صح.`
            : `Each level is passed on its own questions: a level counts when at least ${PASS_MARK_PERCENT}% of its own questions were answered correctly.`}
          {result.achieved !== 'pre-a1' && (
            <>
              {' '}
              {isAr
                ? 'المستوى اللي عدّيته هو السطر الملوّن في سلم المستويات تحت.'
                : 'The highlighted row in the level ladder below is the level you passed.'}
            </>
          )}
        </p>
      </div>

      <div className="pt-graphs">
        <div className="pt-graph">
          <h3>{isAr ? 'سلم المستويات' : 'Level ladder'}</h3>
          <ul className="pt-ladder">
            {[...result.bands].reverse().map((row) => (
              <li key={row.band} className={row.achieved ? 'is-achieved' : ''}>
                <span className="pt-ladder-band" dir="ltr">
                  {row.band}
                </span>
                <span className="pt-ladder-bar" aria-hidden="true">
                  {/* A zero score draws no bar. The 4% floor exists so a small
                      nonzero score stays visible, and applying it to zero made a
                      band with no correct answers read as a score (D5). */}
                  <span
                    style={{
                      width: `${row.served === 0 || row.percent === 0 ? 0 : Math.max(4, row.percent)}%`,
                    }}
                  />
                </span>
                <span className="pt-ladder-value" dir="ltr">
                  {row.served === 0 ? '—' : `${row.percent}%`}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-graph">
          <h3>{isAr ? 'المهارات' : 'Skills'}</h3>
          <ul className="pt-ladder">
            {result.components.map((row) => (
              <li key={row.section}>
                <span className="pt-ladder-band">{SECTION_NAMES[row.section][isAr ? 'ar' : 'en']}</span>
                <span className="pt-ladder-bar" aria-hidden="true">
                  {/* A zero score draws no bar. The 4% floor exists so a small
                      nonzero score stays visible, and applying it to zero made a
                      band with no correct answers read as a score (D5). */}
                  <span
                    style={{
                      width: `${row.served === 0 || row.percent === 0 ? 0 : Math.max(4, row.percent)}%`,
                    }}
                  />
                </span>
                <span className="pt-ladder-value" dir="ltr">
                  {row.served === 0 ? '—' : `${row.percent}%`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="pt-actions">
        {result.certificateEligible && certificateCode && (
          <Link className="button button-blue" to={href(`/placement-test/certificate/${certificateCode}`)}>
            {isAr ? 'اطبع شهادة المستوى' : 'Print your certificate'} <span aria-hidden="true">→</span>
          </Link>
        )}
        {result.registrationOffered ? (
          <Link className="button pt-ghost" to={href('/admissions?program=tech-english')}>
            {isAr ? 'سجّل في كورس اللغة الإنجليزية' : 'Register for the English course'}
          </Link>
        ) : (
          <Link className="button pt-ghost" to={href('/contact-request')}>
            {isAr ? 'تواصل معنا بشأن مستوى أعلى' : 'Talk to us about a higher level'}
          </Link>
        )}
        <button className="button pt-ghost" type="button" onClick={onRestart}>
          {isAr ? 'اختبار جديد' : 'Take the test again'}
        </button>
      </div>

      {result.startLevel && (
        <p className="pt-note">
          {isAr
            ? `أقرب نقطة بداية ليك: المستوى ${result.startLevel} من أربعة. المجموعة تحددها الأكاديمية بحسب السن وتقارب الأعمار بعد التسجيل.`
            : `Your nearest starting point: level ${result.startLevel} of four. The academy sets your group by age and age proximity after registration.`}
        </p>
      )}
      {!result.registrationOffered && (
        <p className="pt-note">
          {isAr
            ? 'نتيجتك أعلى من آخر مستوى في البرنامج، لذا قد يكون الأنسب أن نرشّح لك مسارًا أعلى من الكورس الأساسي. اترك بياناتك وسنعود إليك بترشيح مناسب.'
            : 'Your result is above the top level of the programme, so the standard course would not be the right fit. Leave your details and we will come back with a better suggestion.'}
        </p>
      )}
    </section>
  );
}
