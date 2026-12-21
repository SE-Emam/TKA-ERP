import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';
import { IconAlertTriangle, IconAcademicBadge } from '../student/icons';
import { CONTACT_LABELS, whatsappUrlFor } from '../../lib/contactChannels';
import {
  lookupCertificates,
  maskNationalId,
  isServiceUnavailable,
  THROTTLE_WINDOW_MINUTES,
  formatIssueDate,
  type CertificateRow,
  type LookupMode,
} from './certificateLookupApi';
import { isPlacementCertificateCode } from '../../lib/placementCertificateCode';
import './certificate-lookup.css';

export function CertificateLookupPage() {
  const { locale, href } = useLocale();
  const isAr = locale === 'ar';

  const [mode, setMode] = useState<LookupMode>('number');
  const [value, setValue] = useState('');
  const [results, setResults] = useState<CertificateRow[]>([]);
  const [maskedId, setMaskedId] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [prefilledFromLink, setPrefilledFromLink] = useState(false);
  /**
   * The service could not answer at all (not configured in this build, or the
   * reviewed lookup function is absent). This is never phrased as a system or
   * environment message: the visitor gets one plain sentence and the WhatsApp
   * route to the academy (owner directive 2026-12-16).
   */
  const [degraded, setDegraded] = useState(false);
  /**
   * The search field was submitted empty. Before this the lookup returned
   * silently: no message, no field state, so the button looked broken (UX
   * report, finding 4). The message belongs to the field, in the language the
   * page is open in.
   */
  const [emptyField, setEmptyField] = useState(false);
  /**
   * A placement certificate's code, when the visitor typed one here.
   *
   * The academy issues two kinds of certificate with two code spaces: academic
   * certificates carry a serial of digits, and placement certificates carry ten
   * letters-and-digits minted by the placement test. This page verifies the
   * academic ones. A placement code is not a mistake by the visitor, so it is
   * answered with where its own page is rather than "not a valid number".
   */
  const [placementCode, setPlacementCode] = useState<string | null>(null);
  const lastQuery = useRef<string>('');

  useEffect(() => {
    document.title = isAr ? 'التحقق من الشهادات | TKA Egypt' : 'Certificate Verification | TKA Egypt';
  }, [isAr]);

  // The verification service is not connected in this build. State that plainly
  // instead of returning a fabricated "not found" answer.
  const serviceConnected = Boolean(supabase);

  async function performLookup(query: string, lookupMode: LookupMode) {
    const trimmed = query.trim();
    if (!trimmed) {
      setEmptyField(true);
      return;
    }
    setEmptyField(false);

    // A placement code is a different kind of certificate, not a wrong number.
    // Recognising it costs nothing and the visitor gets the page that can
    // actually verify it. Same alphabet the placement test mints from, and the
    // same shape its own certificate page accepts.
    if (lookupMode === 'number' && isPlacementCertificateCode(trimmed)) {
      const asPlacementCode = trimmed.trim().toUpperCase();
      setPlacementCode(asPlacementCode);
      setSearched(false);
      setResults([]);
      setNotFound(false);
      setError(null);
      setDegraded(false);
      return;
    }

    lastQuery.current = trimmed;
    setPrefilledFromLink(false);
    setError(null);
    setPlacementCode(null);
    setResults([]);
    setMaskedId('');
    setNotFound(false);
    setSearched(true);
    setBusy(true);
    setDegraded(false);

    try {
      // Set the state directly instead of throwing text. Thrown text goes back
      // through isServiceUnavailable(), whose patterns are English only, so an
      // Arabic message never matched and fell through to "try again shortly"
      // for a service that cannot answer at all.
      if (!supabase) {
        setDegraded(true);
        return;
      }

      // A single narrow, server-side lookup returns only the public certificate
      // fields of PUB-04; there is no direct table access from the client.
      const outcome = await lookupCertificates(supabase, lookupMode, trimmed);
      if (outcome.kind === 'unavailable') {
        setDegraded(true);
        return;
      }
      if (outcome.kind === 'throttled') {
        setError(
          isAr
            ? `تمت محاولات كثيرة لهذا الرقم. حاول مرة أخرى بعد نحو ${THROTTLE_WINDOW_MINUTES} دقائق.`
            : `Too many attempts for this number. Try again in about ${THROTTLE_WINDOW_MINUTES} minutes.`,
        );
        return;
      }
      if (outcome.kind === 'invalid') {
        // The number cannot be a certificate number at all: the function
        // refused to read it. That is the visitor's input, not a broken
        // service, so it never takes the "unavailable" card.
        setError(
          lookupMode === 'national-id'
            ? isAr
              ? 'الرقم القومي لازم يكون 14 رقم. راجع الرقم وحاول تاني.'
              : 'A national ID must be 14 digits. Check the number and try again.'
            : isAr
              ? 'هذا ليس رقم شهادة صحيحًا. راجع الرقم كما هو مدوّن على الشهادة.'
              : 'That is not a valid certificate number. Check it as printed on the certificate.',
        );
        return;
      }
      if (outcome.kind === 'not_found') {
        setNotFound(true);
        return;
      }
      setResults(outcome.rows);
      if (lookupMode === 'national-id') setMaskedId(maskNationalId(trimmed));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      // Never surface a raw database string to the public page. Only a raw
      // error reaches this classifier; the known states above are set
      // before it, so a localized message is never tested against it.
      if (isServiceUnavailable(message)) {
        setDegraded(true);
      } else {
        setError(
          isAr
            ? 'تعذّر إتمام التحقق الآن. يرجى المحاولة مرة أخرى بعد قليل.'
            : 'Verification could not be completed right now. Please try again shortly.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  // A link may carry a serial (?cert= / ?number=). It pre-fills the field and
  // stops there: the certificate is shown only after the visitor submits the
  // form themselves, so a shared or history link never displays a certificate
  // on its own. The parameter itself still travels in the link, so the note
  // beside the field says the search is manual.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const certParam = params.get('cert') || params.get('number');
    if (!certParam) return;
    setValue(certParam);
    setMode('number');
    setPrefilledFromLink(true);
  }, []);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    performLookup(value, mode);
  }

  function switchMode(next: LookupMode) {
    setMode(next);
    setValue('');
    setResults([]);
    setNotFound(false);
    setError(null);
    setSearched(false);
    setMaskedId('');
    setEmptyField(false);
  }

  const notFoundMessage = isAr ? 'لا توجد شهادة صادرة لهذا الرقم' : 'No certificate has been issued for this number';

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{isAr ? 'التحقق من صحة الشهادة' : 'Certificate Verification'}</h1>
          <p>
            {isAr
              ? 'تتيح هذه الصفحة لحامل الشهادة أو جهة التحقق البحث بالرقم القومي أو برقم الشهادة، وتعرض بيانات الشهادة الصادرة فقط دون أي بيانات أخرى عن الطالب.'
              : 'This page lets a certificate holder or a verifying party search by national ID or certificate number. It shows the issued certificate data only, never other student information.'}
          </p>
        </div>
      </section>

      <section className="section">
        <div className="wrap certificate-lookup">
          {/* What the page is for, before either state asks for a number. A
              statement of purpose, not a claim that a check has passed: it
              must not repeat or contradict the unavailable card below it. */}
          <p className="certificate-card-note" style={{ margin: 0 }}>
            {isAr
              ? 'هذه الصفحة للتحقق من صدور الشهادة فقط، وليست لعرض ملفها أو تنزيله.'
              : 'This page is only for checking that a certificate was issued. It does not show or download the certificate file.'}
          </p>
          {!serviceConnected || degraded ? (
            <div className="panel-form">
              <h2>{isAr ? 'التحقق الإلكتروني غير متاح حاليًا.' : 'Online verification is not available right now.'}</h2>
              <p className="certificate-card-note" style={{ margin: 0 }}>
                {isAr
                  ? 'ابعت رقم الشهادة على واتساب الأكاديمية وهنأكدها لك.'
                  : 'Send the certificate number to the academy on WhatsApp and we will confirm it for you.'}
              </p>
              <p>
                <a
                  className="button button-blue"
                  href={whatsappUrlFor('certificate', locale)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {CONTACT_LABELS.whatsapp[locale]}
                </a>
              </p>
            </div>
          ) : (
          /* noValidate: the browser used to block the submit on the empty
             required field and say nothing this page could show, which is what
             made the button look dead (finding 4). The page now answers with its
             own field message, in the language it is open in. */
          <form className="panel-form" onSubmit={onSubmit} noValidate>
            <fieldset>
              <legend>{isAr ? 'البحث باستخدام' : 'Search using'}</legend>
              <label className="radio-row">
                <input
                  type="radio"
                  name="lookup-mode"
                  checked={mode === 'number'}
                  onChange={() => switchMode('number')}
                />
                {isAr ? 'رقم الشهادة' : 'Certificate number'}
              </label>
              <label className="radio-row">
                <input
                  type="radio"
                  name="lookup-mode"
                  checked={mode === 'national-id'}
                  onChange={() => switchMode('national-id')}
                />
                {isAr ? 'الرقم القومي' : 'National ID'}
              </label>
            </fieldset>

            <label>
              {mode === 'number'
                ? isAr ? 'رقم الشهادة' : 'Certificate number'
                : isAr ? 'الرقم القومي' : 'National ID'}
              <input
                type="text"
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  if (emptyField) setEmptyField(false);
                }}
                // A serial is at most 16 characters and a national ID is exactly
                // 14 digits; the edge function rejects anything else. The limit
                // here keeps an over-long paste from being sent at all.
                maxLength={mode === 'national-id' ? 14 : 16}
                placeholder={mode === 'number' ? (isAr ? 'أدخل رقم الشهادة كما هو مدوّن عليها' : 'Enter the certificate number as printed') : isAr ? 'أدخل الرقم القومي' : 'Enter the national ID'}
                inputMode={mode === 'national-id' ? 'numeric' : 'text'}
                required
                autoComplete="off"
                spellCheck={false}
                aria-invalid={emptyField || undefined}
                aria-describedby={emptyField ? 'cert-lookup-empty' : undefined}
              />
              {emptyField && (
                <p className="form-message is-error" id="cert-lookup-empty" role="alert">
                  {mode === 'number'
                    ? isAr
                      ? 'اكتب رقم الشهادة أولًا.'
                      : 'Enter the certificate number first.'
                    : isAr
                      ? 'اكتب الرقم القومي أولًا.'
                      : 'Enter the national ID first.'}
                </p>
              )}
            </label>

            {error && (
              <div className="certificate-alert" role="alert">
                <IconAlertTriangle width={16} height={16} />
                <span>{error}</span>
              </div>
            )}

            {placementCode && (
              <div className="certificate-notfound" role="status">
                <span>
                  {isAr
                    ? 'الرقم ده شهادة تحديد مستوى، والتحقق منها على صفحتها.'
                    : 'This is a placement certificate, and it is verified on its own page.'}
                </span>{' '}
                <Link to={href(`/placement-test/certificate/${placementCode}`)}>
                  {isAr ? 'افتح شهادة تحديد المستوى' : 'Open the placement certificate'}
                </Link>
              </div>
            )}

            {notFound && (
              <div className="certificate-notfound" role="status">
                <span>{notFoundMessage}</span>
              </div>
            )}


            {prefilledFromLink && (
              <p className="certificate-card-note" role="status">
                {isAr
                  ? 'تم تعبئة الرقم من الرابط. اضغط «اتحقق دلوقتي» لعرض الشهادة.'
                  : 'The number was filled in from the link. Press "Verify now" to show the certificate.'}
              </p>
            )}
            {/* Enabled even with an empty field: a disabled button with no
                explanation is what made the page look broken (finding 4). The
                submit now answers with the field message instead. */}
            <button className="certificate-verify-btn" type="submit" disabled={busy}>
              {busy ? (isAr ? 'جارٍ التحقق…' : 'Verifying…') : isAr ? 'اتحقق دلوقتي' : 'Verify now'}
            </button>
          </form>
          )}

          {!degraded && serviceConnected && searched && !busy && results.length > 0 && (
            <div className="certificate-results">
              <div className="certificate-results-head">
                <span className="certificate-results-icon" aria-hidden="true">
                  <IconAcademicBadge width={18} height={18} />
                </span>
                <div>
                  <p className="certificate-results-title">
                    {isAr ? 'شهادة صادرة من TKA Egypt' : 'Certificate issued by TKA Egypt'}
                    {results.length > 1 ? ` — ${results.length}` : ''}
                  </p>
                  {maskedId && (
                    <p className="certificate-results-meta">
                      {isAr ? 'الرقم القومي: ' : 'National ID: '}
                      <span dir="ltr">{maskedId}</span>
                    </p>
                  )}
                </div>
              </div>

              {results.map((certificate) => (
                <article className="certificate-card" key={certificate.certificate_number}>
                  <dl>
                    <div>
                      <dt>{isAr ? 'اسم الطالب' : 'Student name'}</dt>
                      <dd>{certificate.student_name}</dd>
                    </div>
                    <div>
                      <dt>{isAr ? 'الكورس' : 'Course'}</dt>
                      <dd>{certificate.course_name}</dd>
                    </div>
                    <div>
                      <dt>{isAr ? 'رقم الشهادة' : 'Certificate number'}</dt>
                      <dd className="certificate-number" dir="ltr">
                        {certificate.certificate_number}
                      </dd>
                    </div>
                    <div>
                      <dt>{isAr ? 'تاريخ الإصدار' : 'Issue date'}</dt>
                      <dd>{formatIssueDate(certificate.issued_at, locale)}</dd>
                    </div>
                  </dl>

                  {/* Owner decision 2026-12-17: the public lookup no longer
                      returns a link to the certificate file, so the two action
                      buttons are gone. The note states that plainly instead of
                      offering a control that cannot work. */}
                  <div className="certificate-card-actions">
                    <p className="certificate-card-note">
                      {isAr
                        ? 'عرض ملف الشهادة غير متاح من هذه الصفحة. التحقق أعلاه يؤكد صدور الشهادة، ويمكن للأكاديمية إرسال الأصل المطبوع أو الملف بالبريد.'
                        : 'Showing the certificate file is not available from this page. The verification above confirms the certificate was issued; the academy can send the printed original or the file by post.'}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}

          {!degraded && searched && !busy && results.length === 0 && !notFound && !error && serviceConnected && (
            <p className="certificate-card-note">
              {isAr ? 'لم تُعرض نتائج لهذا البحث.' : 'No results were returned for this search.'}
            </p>
          )}
        </div>
      </section>
    </>
  );
}
