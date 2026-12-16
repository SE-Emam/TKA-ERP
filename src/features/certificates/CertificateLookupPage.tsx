import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase/client';
import { useLocale } from '../../i18n/locale';
import { IconAlertTriangle, IconAcademicBadge, IconWhatsApp } from '../student/icons';
import { CONTACT_LABELS, whatsappUrlFor } from '../../lib/contactChannels';
import {
  lookupCertificates,
  maskNationalId,
  isServiceUnavailable,
  safeDocumentUrl,
  THROTTLE_WINDOW_MINUTES,
  formatIssueDate,
  type CertificateRow,
  type LookupMode,
} from './certificateLookupApi';
import './certificate-lookup.css';

export function CertificateLookupPage() {
  const { locale } = useLocale();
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
  const lastQuery = useRef<string>('');

  useEffect(() => {
    document.title = isAr ? 'التحقق من الشهادات | TKA Egypt' : 'Certificate Verification | TKA Egypt';
  }, [isAr]);

  // The verification service is not connected in this build. State that plainly
  // instead of returning a fabricated "not found" answer.
  const serviceConnected = Boolean(supabase);

  async function performLookup(query: string, lookupMode: LookupMode) {
    const trimmed = query.trim();
    if (!trimmed) return;
    lastQuery.current = trimmed;
    setPrefilledFromLink(false);
    setError(null);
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
      if (outcome.kind === 'not_found') {
        setNotFound(true);
        return;
      }
      setResults(outcome.rows);
      if (lookupMode === 'national-id') setMaskedId(maskNationalId(trimmed));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      // Never surface a raw database string to the public page. Only a raw
      // error reaches this classifier; the two known states above are set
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
  }

  const notFoundMessage = isAr ? 'لا توجد شهادة صادرة لهذا الرقم' : 'No certificate has been issued for this number';

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <p className="eyebrow">
            <span aria-hidden="true" /> {isAr ? 'الاستعلام العام' : 'PUBLIC VERIFICATION'}
          </p>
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
          {!serviceConnected || degraded ? (
            <div className="panel-form">
              <h2>{isAr ? 'التحقق الإلكتروني مش متاح دلوقتي.' : 'Online verification is not available right now.'}</h2>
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
                  <IconWhatsApp width={16} height={16} /> {CONTACT_LABELS.whatsapp[locale]}
                </a>
              </p>
              <p className="certificate-card-note" style={{ margin: 0 }}>
                {isAr
                  ? 'مفيش أي بيانات اتبعتت من الصفحة دي.'
                  : 'Nothing was sent from this page.'}
              </p>
            </div>
          ) : (
          <form className="panel-form" onSubmit={onSubmit}>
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
                onChange={(event) => setValue(event.target.value)}
                placeholder={mode === 'number' ? (isAr ? 'أدخل رقم الشهادة كما هو مدوّن عليها' : 'Enter the certificate number as printed') : isAr ? 'أدخل الرقم القومي' : 'Enter the national ID'}
                inputMode={mode === 'national-id' ? 'numeric' : 'text'}
                required
                autoComplete="off"
                spellCheck={false}
              />
            </label>

            {error && (
              <div className="certificate-alert" role="alert">
                <IconAlertTriangle width={16} height={16} />
                <span>{error}</span>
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
                  ? 'تم تعبئة الرقم من الرابط. اضغط «تحقق الآن» لعرض الشهادة.'
                  : 'The number was filled in from the link. Press "Verify now" to show the certificate.'}
              </p>
            )}
            <button className="certificate-verify-btn" type="submit" disabled={busy || value.trim() === ''}>
              {busy ? (isAr ? 'جارٍ التحقق…' : 'Verifying…') : isAr ? 'تحقق الآن' : 'Verify now'}
            </button>
          </form>
          )}

          {searched && !busy && results.length > 0 && (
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

                  <div className="certificate-card-actions">
                    {safeDocumentUrl(certificate.document_url) ? (
                      <>
                        <a
                          className="certificate-action"
                          href={safeDocumentUrl(certificate.document_url) as string}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {isAr ? 'فتح الشهادة الرقمية' : 'Open digital certificate'}
                        </a>
                        <a
                          className="certificate-action"
                          href={safeDocumentUrl(certificate.document_url) as string}
                          download
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {isAr ? 'تنزيل / طباعة PDF' : 'Download / print PDF'}
                        </a>
                      </>
                    ) : (
                      <p className="certificate-card-note">
                        {isAr
                          ? 'ملف الشهادة الرقمية غير متاح في هذا السجل. يمكن للأكاديمية إرسال الأصل المطبوع بالبريد.'
                          : 'The digital file is not available for this record. The academy can send the printed original by post.'}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {searched && !busy && results.length === 0 && !notFound && !error && serviceConnected && (
            <p className="certificate-card-note">
              {isAr ? 'لم تُعرض نتائج لهذا البحث.' : 'No results were returned for this search.'}
            </p>
          )}
        </div>
      </section>
    </>
  );
}
