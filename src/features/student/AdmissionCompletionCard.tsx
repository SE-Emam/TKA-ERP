// The post-approval step: the national ID and the photo, in one card.
//
// Shown on the student page only when an approved application exists for the
// signed-in student. Two fields, each with its own state, so a photo that fails
// never loses a typed national ID and a refused ID never loses an uploaded
// photo (approved plan rev 7, section 4.2).
//
// The card collects nothing new: the family types fourteen digits, and the date
// of birth comes from the application the academy already approved. The photo is
// re-encoded here before it is sent, which is what drops the phone's metadata —
// including the GPS coordinates of the home — so the file that leaves the
// browser carries the picture and nothing else.
//
// Styling: the site's existing classes only (.panel-form, .notice,
// .form-footnote, .form-message). No new class is introduced here.

import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { useLocale } from '../../i18n/locale';
import { supabase } from '../../lib/supabase/client';
import { nationalIdProblem, photoFileProblem, preparePhoto } from './photoPreparation';

type IdState = 'idle' | 'saving' | 'saved' | 'review';

export function AdmissionCompletionCard() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  const [visibility, setVisibility] = useState<'checking' | 'hidden' | 'open'>('checking');
  const [idValue, setIdValue] = useState('');
  const [idState, setIdState] = useState<IdState>('idle');
  const [idError, setIdError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoDone, setPhotoDone] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!supabase || !user?.id) {
      setVisibility('hidden');
      return;
    }
    supabase
      .from('admissions')
      .select('id')
      .eq('applicant_user_id', user.id)
      .eq('status', 'approved')
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setVisibility(!error && data ? 'open' : 'hidden');
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  if (visibility !== 'open' || !supabase || !user?.id) return null;

  const studentId = user.id;

  async function saveNationalId(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = nationalIdProblem(idValue, locale);
    if (problem) {
      setIdError(problem);
      return;
    }
    setIdError(null);
    setIdState('saving');
    const digits = idValue.replace(/\D/g, '');
    const { error } = await supabase!.functions.invoke('student-national-id', {
      body: { student_id: studentId, national_id: digits },
      headers: { 'x-locale': locale },
    });
    if (!error) {
      setIdState('saved');
      setIdValue('');
      return;
    }
    // 409 means the number is blocked or already on another record: the same
    // neutral answer either way, and the family is told it is under review.
    let status = 0;
    try {
      const context = (error as { context?: { status?: number } }).context;
      status = context?.status ?? 0;
    } catch {
      status = 0;
    }
    setIdState(status === 409 ? 'review' : 'idle');
    if (status !== 409) {
      setIdError(
        isAr
          ? 'تعذّر حفظ الرقم القومي دلوقتي. جرّب تاني بعد شوية، أو كلّمنا على واتساب الأكاديمية.'
          : 'The national ID could not be saved right now. Try again shortly, or contact the academy on WhatsApp.',
      );
    }
  }

  async function uploadPhoto(file: File | null) {
    if (!file) return;
    const problem = photoFileProblem({ type: file.type, size: file.size }, locale);
    if (problem) {
      setPhotoError(problem);
      return;
    }
    setPhotoError(null);
    setPhotoBusy(true);
    setPhotoName(file.name);
    try {
      const prepared = await preparePhoto(file);
      if (!prepared) {
        setPhotoError(
          isAr ? 'مش قادرين نقرا الصورة دي. جرّب صورة تانية من الموبايل.' : 'This photo could not be read. Try another photo from your phone.',
        );
        return;
      }
      const { error } = await supabase!.functions.invoke('student-photo', {
        body: { action: 'upload', studentId, dataBase64: prepared.dataBase64 },
        headers: { 'x-locale': locale },
      });
      if (error) {
        let message: string | null = null;
        try {
          const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
          if (context && typeof context.json === 'function') {
            const parsed = (await context.json()) as { message?: unknown };
            if (typeof parsed?.message === 'string') message = parsed.message;
          }
        } catch {
          message = null;
        }
        setPhotoError(
          message ??
            (isAr ? 'تعذّر رفع الصورة دلوقتي. جرّب تاني بعد شوية.' : 'The photo could not be uploaded right now. Try again shortly.'),
        );
        return;
      }
      setPhotoDone(true);
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <section className="panel-form" aria-labelledby="admission-completion-title" style={{ marginBottom: 24 }}>
      <h3 id="admission-completion-title" className="step-title">
        {isAr ? 'استكمال بيانات الطالب' : 'Complete the student details'}
      </h3>
      <p className="form-footnote" style={{ marginTop: -6 }}>
        {isAr
          ? 'طلبك اتقبل. باقي خطوتين: الرقم القومي وصورة الطالب. تقدر تعمل واحدة دلوقتي والتانية بعدين.'
          : 'Your application was approved. Two steps remain: the national ID and the student photo. You can do one now and the other later.'}
      </p>

      <form onSubmit={saveNationalId} noValidate>
        <label>
          {isAr ? 'الرقم القومي للطالب (14 رقمًا)' : "Student national ID (14 digits)"}
          <input
            type="text"
            name="student-national-id"
            inputMode="numeric"
            dir="ltr"
            maxLength={14}
            value={idValue}
            onChange={(event) => {
              setIdValue(event.target.value);
              setIdError(null);
            }}
            placeholder="29901011234567"
            autoComplete="off"
            disabled={idState === 'saving' || idState === 'saved' || idState === 'review'}
          />
        </label>
        {idError && (
          <p className="form-message is-error" role="alert">
            {idError}
          </p>
        )}
        {idState === 'saved' && (
          <p className="notice" role="status">
            {isAr ? 'تم حفظ الرقم القومي.' : 'The national ID was saved.'}
          </p>
        )}
        {idState === 'review' && (
          <p className="notice" role="status">
            {isAr
              ? 'تم استلام الرقم وهو قيد المراجعة. الأكاديمية هتتواصل معاك لو محتاجة أي حاجة.'
              : 'The number was received and is under review. The academy will contact you if anything is needed.'}
          </p>
        )}
        {idState !== 'saved' && idState !== 'review' && (
          <button className="button button-blue" type="submit" disabled={idState === 'saving'}>
            {idState === 'saving'
              ? isAr ? 'جارٍ الحفظ…' : 'Saving…'
              : isAr ? 'حفظ الرقم القومي' : 'Save the national ID'}
          </button>
        )}
      </form>

      <div>
        <label htmlFor="student-photo-input">
          {isAr ? 'صورة الطالب' : 'Student photo'}
        </label>
        <input
          id="student-photo-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={photoBusy || photoDone}
          onChange={(event) => uploadPhoto(event.target.files?.[0] ?? null)}
        />
        <p className="form-footnote">
          {isAr
            ? 'صورة عادية من كاميرا الموبايل بتنفع. بنصغّرها ونشيل بياناتها المخزنة (زي مكان التصوير) قبل ما تتحفظ.'
            : 'A normal photo from the phone camera is fine. It is resized and its stored metadata (such as where it was taken) is removed before it is kept.'}
        </p>
        {photoName && <p className="form-footnote" dir="ltr">{photoName}</p>}
        {photoBusy && (
          <p className="form-message" role="status">
            {isAr ? 'جارٍ رفع الصورة…' : 'Uploading the photo…'}
          </p>
        )}
        {photoError && (
          <p className="form-message is-error" role="alert">
            {photoError}
          </p>
        )}
        {photoDone && (
          <p className="notice" role="status">
            {isAr ? 'تم رفع صورة الطالب.' : 'The student photo was uploaded.'}
          </p>
        )}
      </div>
    </section>
  );
}
