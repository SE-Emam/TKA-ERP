// The printable placement certificate.
//
// Public by design: the code in the URL is the whole key, so the visitor can
// print or keep the page without an account. It shows the level demonstrated, the
// date, the validity the owner asked for (six months) and one plain sentence that
// this is a TKA Egypt placement result, not an official CEFR examination.
//
// The signature block is deliberately a printed name and title on a ruled line.
// The owner's signature image goes there when he supplies it: set
// SIGNATURE_IMAGE below to the imported asset and nothing else changes. Nothing
// is drawn, traced or invented in its place.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { StatusPanel } from '../../components/shared/StatusPanel';
import logo from '../../assets/logo-blue-header.webp';
import { isPlacementCertificateCode, normalisePlacementCertificateCode } from '../../lib/placementCertificateCode';
import { certificateRobotsDirective } from '../../lib/robots';
import { setRobotsDirective } from '../../lib/seo';
import {
  LEVEL_NAMES,
  fetchCertificate,
  formatCertificateDate,
  type CertificateRecord,
} from './placementTestApi';
import './placement-test.css';

/** Set this to the owner's signature asset when he sends it. */
const SIGNATURE_IMAGE: string | null = null;

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; record: CertificateRecord }
  | { kind: 'missing' }
  | { kind: 'error'; message: string };

export function PlacementCertificatePage() {
  const { locale, href } = useLocale();
  const isAr = locale === 'ar';
  const params = useParams<{ code: string }>();
  // A link that ends in a slash must still find its certificate (2026-12-21).
  const code = normalisePlacementCertificateCode(params.code);
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    document.title = isAr ? 'شهادة تحديد المستوى | TKA Egypt' : 'Placement certificate | TKA Egypt';
  }, [isAr]);

  // A code that names no certificate must not be offered to a crawler as a valid
  // page. The status stays 200 — a static host cannot know whether the record
  // exists before this page asks — so this is a mitigation, not a status fix.
  useEffect(() => {
    setRobotsDirective(certificateRobotsDirective(state.kind));
  }, [state.kind]);

  useEffect(() => {
    let cancelled = false;
    if (!isPlacementCertificateCode(code)) {
      setState({ kind: 'missing' });
      return;
    }
    fetchCertificate(code).then((response) => {
      if (cancelled) return;
      if (!response.ok) {
        setState({
          kind: 'error',
          message: isAr ? 'تعذّر التحقق من الشهادة الآن.' : 'The certificate could not be checked right now.',
        });
        return;
      }
      setState(response.value ? { kind: 'ready', record: response.value } : { kind: 'missing' });
    });
    return () => {
      cancelled = true;
    };
  }, [code, isAr]);

  if (state.kind === 'loading') {
    return (
      <section className="section wrap">
        <StatusPanel kind="loading" message={isAr ? 'جارٍ التحقق من الشهادة…' : 'Checking the certificate…'} />
      </section>
    );
  }

  if (state.kind === 'error') {
    return (
      <section className="section wrap">
        <StatusPanel kind="error" message={state.message} />
      </section>
    );
  }

  if (state.kind === 'missing') {
    return (
      <section className="section wrap pt-missing">
        <h1>{isAr ? 'الشهادة غير موجودة' : 'Certificate not found'}</h1>
        <p>
          {isAr
            ? 'الكود غير صحيح أو الشهادة أُلغيت. راجع الكود المطبوع على الشهادة، أو ابدأ الاختبار من جديد.'
            : 'The code is wrong or the certificate was withdrawn. Check the code printed on the certificate, or take the test again.'}
        </p>
        <Link className="button button-blue" to={href('/placement-test')}>
          {isAr ? 'صفحة الاختبار' : 'The placement test'}
        </Link>
      </section>
    );
  }

  const { record } = state;
  // The certificate prints the name the student read on their own screen, from
  // the same table the result screen uses (owner decision 2026-12-21).
  const level = LEVEL_NAMES[record.level];
  const issued = formatCertificateDate(record.issuedAt, locale);
  const expires = formatCertificateDate(record.expiresAt, locale);

  return (
    <div className="pt-cert-page">
      <div className="pt-print-actions">
        <button className="button button-blue" type="button" onClick={() => window.print()}>
          {isAr ? 'اطبع الشهادة' : 'Print the certificate'}
        </button>
        <Link className="button pt-ghost" to={href('/placement-test')}>
          {isAr ? 'اختبار جديد' : 'New test'}
        </Link>
      </div>

      <article className="pt-certificate" lang={isAr ? 'ar' : 'en'} dir={isAr ? 'rtl' : 'ltr'}>
        <header className="pt-cert-head">
          <img src={logo} alt="TKA Egypt" className="pt-cert-logo" />
          <p className="pt-cert-org">TKA Egypt</p>
        </header>

        <h1 className="pt-cert-title">
          {isAr ? 'شهادة تحديد مستوى اللغة الإنجليزية' : 'English Placement Certificate'}
        </h1>
        <p className="pt-cert-lead">{isAr ? 'تشهد الأكاديمية بأن' : 'This certifies that'}</p>
        <p className="pt-cert-name">{record.name}</p>
        <p className="pt-cert-lead">
          {isAr
            ? 'أتمّ اختبار تحديد المستوى وحقّق المستوى التالي في الإنجليزية التقنية:'
            : 'completed the placement test and demonstrated the following level in technical English:'}
        </p>

        <p className="pt-cert-level" dir="ltr">
          {record.level}
        </p>
        <p className="pt-cert-level-name">{isAr ? level.ar : level.en}</p>

        <dl className="pt-cert-meta">
          <div>
            <dt>{isAr ? 'تاريخ الإصدار' : 'Issued'}</dt>
            <dd>{issued}</dd>
          </div>
          <div>
            <dt>{isAr ? 'صالحة حتى' : 'Valid until'}</dt>
            <dd>{expires}</dd>
          </div>
          <div>
            <dt>{isAr ? 'كود التحقق' : 'Verification code'}</dt>
            <dd dir="ltr">{record.code}</dd>
          </div>
        </dl>

        <div className="pt-cert-sign">
          <div className="pt-cert-sign-line">
            {SIGNATURE_IMAGE ? <img src={SIGNATURE_IMAGE} alt="" className="pt-cert-sign-img" /> : null}
          </div>
          <p className="pt-cert-sign-name">{isAr ? 'م. إمام عبد العزيز' : 'Eng. Emam Abdullaziz'}</p>
          <p className="pt-cert-sign-role">
            {isAr ? 'المؤسس والمدير التنفيذي' : 'Founder and Executive Director'}
          </p>
        </div>

        <footer className="pt-cert-foot">
          <p>
            {isAr
              ? 'هذه شهادة تحديد مستوى صادرة عن TKA Egypt بناءً على نتيجة الاختبار، وتُستخدم لتحديد المستوى داخل الأكاديمية، وصلاحيتها ستة أشهر من تاريخ الإصدار. وهي ليست امتحانًا رسميًا للإطار الأوروبي المرجعي للغات (CEFR).'
              : 'This is a placement result issued by TKA Egypt from the test score. It is used for placement within the academy, is valid for six months from the issue date, and is not an official CEFR examination.'}
          </p>
          <p dir="ltr" className="pt-cert-verify">
            tka-egypt.com/placement-test/certificate/{record.code}
          </p>
        </footer>
      </article>
    </div>
  );
}
