import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusPanel } from '../../components/shared/StatusPanel';
import { useLocale } from '../../i18n/locale';
import {
  GUARDIAN_NAME_MAX,
  GUARDIAN_NAME_MIN,
  normalizeContactPhone,
  normalizeGuardianName,
  validateContactRequest,
  type ContactRequestFieldError,
} from '../../lib/contactRequest';
import { readContactRequestGate, type ContactRequestGate } from '../../lib/contactRequestGate';
import { isSupabaseConfigured, supabase } from '../../lib/supabase/client';
import { CONTACT_LABELS, FACEBOOK_URL, whatsappUrlFor } from '../../lib/contactChannels';
import '../../pages/contact-request.css';

interface LiveCourseOption {
  id: string;
  slug: string;
  title: string;
}

type Notice = { kind: 'success' | 'error'; message: string } | null;

function fieldErrorCopy(code: ContactRequestFieldError, ar: boolean): string {
  switch (code) {
    case 'name_required':
      return ar ? 'اكتب اسم ولي الأمر.' : 'Enter the guardian name.';
    case 'name_length':
      return ar
        ? `الاسم لازم يكون بين ${GUARDIAN_NAME_MIN} و ${GUARDIAN_NAME_MAX} حرف.`
        : `The name must be ${GUARDIAN_NAME_MIN}–${GUARDIAN_NAME_MAX} characters.`;
    case 'phone_required':
      return ar ? 'اكتب رقم الموبايل.' : 'Enter the mobile number.';
    case 'phone_invalid':
      return ar
        ? 'رقم غير صحيح — مثال: 01012345678 أو +201012345678.'
        : 'Invalid number — e.g. 01012345678 or +201012345678.';
    case 'consent_required':
      return ar
        ? 'لازم توافق على التواصل عشان نقدر نرد عليك.'
        : 'Agree to be contacted so we can reply.';
  }
}

/**
 * Minimal guardian contact request.
 *
 * A visitor who is not ready for the five-step application, or who cannot sign
 * in to submit it, leaves a guardian name, one phone number and the programme
 * they asked about. The academy calls back and completes registration with
 * them. Nothing else is collected here: no national ID, no date of birth, no
 * address, no student name, no documents.
 *
 * The form is only rendered when the database says the intake is open. While
 * it is closed the page states that plainly instead of offering a form whose
 * save would be refused. See
 * supabase/migrations/20261220000000_guardian_contact_requests.sql.
 */
export function ContactRequestPage() {
  const { locale, href } = useLocale();
  const ar = locale === 'ar';

  const [gate, setGate] = useState<ContactRequestGate | 'checking'>('checking');
  const [courses, setCourses] = useState<LiveCourseOption[]>([]);
  const [coursesUnavailable, setCoursesUnavailable] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ContactRequestFieldError[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedPhone, setSubmittedPhone] = useState<string | null>(null);

  useEffect(() => {
    document.title = ar ? 'اطلب مكالمة | TKA Egypt' : 'Request a call | TKA Egypt';
  }, [ar]);

  useEffect(() => {
    let cancelled = false;
    readContactRequestGate().then((next) => {
      if (!cancelled) setGate(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (gate !== 'open' || !supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('courses')
          .select('id, slug, title')
          .eq('published', true)
          .eq('mode', 'approval_required')
          .retry(false);
        if (cancelled) return;
        if (error) throw error;
        setCourses((data as LiveCourseOption[]) ?? []);
      } catch {
        // The programme list is optional on this form, so a catalogue failure
        // never blocks the request: the family can still be called back.
        if (!cancelled) setCoursesUnavailable(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [gate]);

  function hasError(code: ContactRequestFieldError) {
    return fieldErrors.includes(code);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const errors = validateContactRequest({ guardianName, phone, consentGiven: consent });
    setFieldErrors(errors);
    if (errors.length > 0) return;

    if (!isSupabaseConfigured || !supabase) {
      setNotice({
        kind: 'error',
        message: ar
          ? 'الخدمة غير متاحة حاليًا، فلم نتمكن من تسجيل الطلب. بياناتك لا تزال في الصفحة — أعد المحاولة بعد قليل أو تواصل معنا عبر واتساب.'
          : 'The request service is not connected right now, so the request was not recorded. Your details are still on the page — please try again shortly.',
      });
      return;
    }

    const normalizedPhone = normalizeContactPhone(phone);
    setSubmitting(true);
    try {
      const payload: Record<string, string | boolean> = {
        guardian_name: normalizeGuardianName(guardianName),
        phone: normalizedPhone,
        locale,
        consent_given: true,
      };
      if (selectedCourseId) payload.course_id = selectedCourseId;

      // The intake goes through the rate-limited edge function (gate
      // readiness). The database still refuses the write while the gate is
      // closed, so this is an additional guard, never a replacement for it.
      const { error } = await supabase.functions.invoke('contact-request', { body: payload });
      if (error) {
        const status = (error as { context?: { status?: number } }).context?.status;
        if (status === 429) {
          throw new Error(
            ar
              ? 'محاولات كثيرة من الاتصال ده. جرّب تاني بعد شوية.'
              : 'Too many attempts from this connection. Please try again in a little while.',
          );
        }
        if (status === 409) {
          throw new Error(
            ar
              ? 'التسجيل مغلق حاليًا، ولم يُسجَّل أي شيء.'
              : 'The intake is closed right now, so nothing was recorded.',
          );
        }
        throw error;
      }

      setSubmittedPhone(normalizedPhone);
      setNotice(null);
    } catch (err: unknown) {
      // A refusal here can mean the gate closed between render and submit; the
      // form keeps the typed values and states that nothing was recorded.
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  }

  const open = gate === 'open';

  // The page never promises a callback the academy has not agreed to run yet,
  // and while the intake is closed or unreachable it does not invite anyone.
  const heroTitle = open
    ? ar
      ? 'اطلب مكالمة من الأكاديمية'
      : 'Ask the academy to call you'
    : ar
      ? 'طلب مكالمة من الأكاديمية'
      : 'A call request for the academy';

  // Owner decision 2026-12-21 (D-12): the page says the state once. The hero
  // used to repeat, in its own sentence, the closed or checking state that the
  // panel below already carried, so it now speaks only while the form is open.
  // While the intake is closed or unreachable the panel below is the one place
  // that says so, and there is no "checking" line while the gate is read: the
  // read resolves in well under a second and the line only added a second
  // wording of the same state.
  const heroCopy = open
    ? ar
      ? 'هذا الطلب ليس التسجيل النهائي. إذا تمكنت الأكاديمية من المتابعة، ستتواصل معك على الرقم الذي تتركه.'
      : 'This request is not the final registration. If the academy can follow up, it will contact you on the number you leave.'
    : '';

  // One sentence per state (D-12). The old closed copy ended by pointing at the
  // admissions page, whose button sits directly under it and says the same
  // thing, and the old unavailable copy explained the same state twice.
  const closedTitle = ar ? 'الاستمارة غير متاحة حاليًا.' : 'This form is not available right now.';
  const closedCopy = ar
    ? 'لا نستقبل طلبات مكالمات من الموقع حاليًا، ولم يُسجَّل أي بيانات.'
    : 'We are not taking call requests from the site right now, and nothing was recorded.';
  const unavailableTitle = ar ? 'تعذّر التحقق من الخدمة.' : 'We could not check the service.';
  const unavailableCopy = ar ? 'جرّب تحديث الصفحة بعد قليل.' : 'Please try refreshing the page shortly.';

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{heroTitle}</h1>
          {heroCopy && <p>{heroCopy}</p>}
        </div>
      </section>

      <section className="section wrap form-layout">
        <div>
          <h2>{ar ? 'الطلب يحتاج عنصرين فقط.' : 'The request needs two things only.'}</h2>
          <p className="intro-copy">
            {ar
              ? 'هذا الطلب ليس التسجيل النهائي. نسجّل اسم ولي الأمر ورقمًا واحدًا للتواصل، وتستخدمهما الأكاديمية للمتابعة.'
              : 'This request is not the final registration. We record the guardian name and one contact number, and the academy uses them to follow up.'}
          </p>

          <div className="contact-request-scope">
            <div>
              <h3>{ar ? 'اللي بنطلبه في الطلب' : 'What the request asks for'}</h3>
              <ul>
                <li>{ar ? 'اسم ولي الأمر' : 'Guardian name'}</li>
                <li>{ar ? 'رقم موبايل أو واتساب واحد' : 'One mobile or WhatsApp number'}</li>
                <li>{ar ? 'البرنامج اللي بتسأل عنه (اختياري)' : 'The programme you asked about (optional)'}</li>
              </ul>
            </div>
            <div>
              <h3>{ar ? 'غير مطلوب حاليًا' : 'Not asked now'}</h3>
              <ul>
                <li>{ar ? 'الرقم القومي' : 'National ID'}</li>
                <li>{ar ? 'تاريخ الميلاد أو العنوان' : 'Date of birth or address'}</li>
                <li>{ar ? 'بيانات الطالب أو أي مستندات' : 'Student details or documents'}</li>
              </ul>
            </div>
          </div>

          <p className="form-footnote" style={{ marginTop: 18 }}>
            <Link className="inline-link" to={href('/admissions')} style={{ marginTop: 0 }}>
              {ar ? 'معلومات القبول والتسجيل' : 'Admissions information'}
            </Link>
          </p>

          {/* Owner directive 2026-12-16: the two contact channels are on this
              page too, not only in the header and footer. Owner directive
              2026-12-17: the brand icons live in the footer only, so these two
              are text links. */}
          <div className="hero-actions">
            <a
              className="inline-link"
              href={whatsappUrlFor('registration', locale)}
              target="_blank"
              rel="noopener noreferrer"
              style={{ marginTop: 0 }}
            >
              {CONTACT_LABELS.whatsapp[locale]}{' '}
              <span aria-hidden="true">→</span>
            </a>
            <a
              className="inline-link"
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ marginTop: 0 }}
            >
              {CONTACT_LABELS.facebook[locale]}{' '}
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>

        {(gate === 'closed' || gate === 'unavailable') && (
          <div className="panel-form contact-request-closed" data-state={gate}>
            <h3 className="contact-request-closed-title">
              {gate === 'closed' ? closedTitle : unavailableTitle}
            </h3>
            <p>{gate === 'closed' ? closedCopy : unavailableCopy}</p>
            <Link className="button button-blue" to={href('/admissions')}>
              {ar ? 'معلومات القبول والتسجيل' : 'Admissions information'} <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}

        {gate === 'open' && submittedPhone && (
          <div className="panel-form contact-request-done">
            <h3 className="contact-request-done-title">
              {ar ? 'وصلنا طلبك.' : 'We have your request.'}
            </h3>
            <p>
              {ar
                ? `إذا تمكنت الأكاديمية من المتابعة، ستتواصل معك على ${submittedPhone} لإكمال التسجيل. إذا كان الرقم غير صحيح، أرسل الطلب مرة أخرى بالرقم الصحيح.`
                : `If the academy can follow up, it will contact you on ${submittedPhone} to complete registration. If the number is wrong, send the request again with the correct one.`}
            </p>
            <p className="form-footnote">
              {ar
                ? 'لم تُسجَّل بيانات أخرى، ولم تُدفع أي رسوم.'
                : 'Nothing else was recorded and no fees were paid.'}
            </p>
          </div>
        )}

        {gate === 'open' && !submittedPhone && (
          <form className="panel-form" onSubmit={handleSubmit} autoComplete="on" noValidate>
            {notice && (
              <StatusPanel kind={notice.kind === 'error' ? 'error' : 'success'} message={notice.message} />
            )}

            <label>
              {ar ? 'اسم ولي الأمر' : 'Guardian name'}
              <input
                type="text"
                name="guardian-name"
                required
                maxLength={GUARDIAN_NAME_MAX}
                autoComplete="name"
                value={guardianName}
                className={hasError('name_required') || hasError('name_length') ? 'field-invalid' : undefined}
                aria-invalid={hasError('name_required') || hasError('name_length')}
                onChange={(event) => {
                  setGuardianName(event.target.value);
                  setFieldErrors([]);
                }}
              />
            </label>
            {(hasError('name_required') || hasError('name_length')) && (
              <p className="form-message is-error" role="alert">
                {fieldErrorCopy(hasError('name_required') ? 'name_required' : 'name_length', ar)}
              </p>
            )}

            <label>
              {ar ? 'رقم الموبايل أو الواتساب' : 'Mobile or WhatsApp number'}
              <input
                type="tel"
                name="phone"
                required
                inputMode="tel"
                maxLength={20}
                autoComplete="tel"
                placeholder={ar ? 'مثال: 01012345678' : 'e.g. 01012345678'}
                value={phone}
                className={hasError('phone_required') || hasError('phone_invalid') ? 'field-invalid' : undefined}
                aria-invalid={hasError('phone_required') || hasError('phone_invalid')}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setFieldErrors([]);
                }}
              />
            </label>
            {(hasError('phone_required') || hasError('phone_invalid')) && (
              <p className="form-message is-error" role="alert">
                {fieldErrorCopy(hasError('phone_required') ? 'phone_required' : 'phone_invalid', ar)}
              </p>
            )}

            <label>
              {ar ? 'البرنامج اللي بتسأل عنه (اختياري)' : 'Programme you are asking about (optional)'}
              <select
                name="program"
                value={selectedCourseId}
                onChange={(event) => setSelectedCourseId(event.target.value)}
              >
                <option value="">
                  {coursesUnavailable
                    ? ar
                      ? 'قائمة البرامج غير متاحة حاليًا — لا مشكلة'
                      : 'Programme list unavailable right now — that is fine'
                    : ar
                      ? 'غير محدد — نحدده في المكالمة'
                      : 'Not sure — decide on the call'}
                </option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="contact-request-consent">
              <input
                type="checkbox"
                name="consent"
                checked={consent}
                aria-invalid={hasError('consent_required')}
                onChange={(event) => {
                  setConsent(event.target.checked);
                  setFieldErrors([]);
                }}
              />
              <span>
                {ar
                  ? 'أوافق على أن تتواصل معي الأكاديمية على هذا الرقم بخصوص التسجيل.'
                  : 'I agree that the academy may contact me on this number about registration.'}
              </span>
            </label>
            {hasError('consent_required') && (
              <p className="form-message is-error" role="alert">
                {fieldErrorCopy('consent_required', ar)}
              </p>
            )}

            <button className="button button-blue" type="submit" disabled={submitting}>
              {submitting
                ? ar
                  ? 'جارٍ الإرسال…'
                  : 'Sending…'
                : ar
                  ? 'ابعت الطلب'
                  : 'Send the request'}{' '}
              <span aria-hidden="true">→</span>
            </button>
          </form>
        )}
      </section>
    </>
  );
}
