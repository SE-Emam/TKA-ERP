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

/**
 * What the family reads when the national ID could not be saved.
 *
 * The answers the save path can give are not the same problem, and only one of
 * them is worth trying again in a minute:
 *   - 401 the session has ended: permanent until the family signs in again.
 *   - 400 the number, or the date of birth on the approved application, was not
 *     accepted: permanent until something is corrected.
 *   - 403 the account may not write this record: permanent until the academy
 *     changes it.
 *   - 404 the save service answered that it is not there, and 503 it answered
 *     that it is not configured: both permanent until someone fixes the service,
 *     because neither is a matter of load that clears on its own.
 *   - 429 too many attempts in a short while: time-bound, so retrying later does
 *     work, and the family is told to wait rather than to try again shortly.
 *   - anything else (500, a dropped connection) is a save that failed on the way,
 *     which is the one case that keeps the retry wording.
 * A 409 never reaches this function: the card switches to its neutral
 * "under review" state for a blocked or already-saved number.
 */
function nationalIdSaveMessage(status: number, isAr: boolean): string {
  if (status === 401) {
    return isAr
      ? 'الجلسة انتهت. سجّل الدخول من جديد وحاول تحفظ الرقم القومي تاني.'
      : 'Your session has ended. Sign in again and save the national ID once more.';
  }
  if (status === 400) {
    return isAr
      ? 'الرقم القومي مش مقبول. راجع الأربعتاشر رقم وجرب تاني، ولو المشكلة فضلت كلّمنا على واتساب الأكاديمية.'
      : 'The national ID was not accepted. Check the fourteen digits and try again; if it still fails, message the academy on WhatsApp.';
  }
  if (status === 403) {
    return isAr
      ? 'الرقم القومي مش متاح للحساب ده. كلّمنا على واتساب الأكاديمية وإحنا نراجعه معاك.'
      : 'This national ID is not available to this account. Message the academy on WhatsApp and we will review it with you.';
  }
  if (status === 404) {
    return isAr
      ? 'مش لاقيين خدمة الحفظ بتاعة الرقم القومي. كلّمنا على واتساب الأكاديمية وإحنا نحفظه معاك.'
      : 'We could not find the service that saves the national ID. Message the academy on WhatsApp and we will save it with you.';
  }
  if (status === 503) {
    return isAr
      ? 'خدمة حفظ الرقم القومي مش متاحة دلوقتي. كلّمنا على واتساب الأكاديمية وإحنا نحفظه معاك.'
      : 'The service that saves the national ID is not available right now. Message the academy on WhatsApp and we will save it with you.';
  }
  if (status === 429) {
    return isAr
      ? 'حاولت تحفظ الرقم القومي مرات كتير في وقت قصير. استنى شوية وجرب تاني.'
      : 'You have tried to save the national ID several times in a short while. Wait a little, then try again.';
  }
  return isAr
    ? 'تعذّر حفظ الرقم القومي دلوقتي. جرّب تاني بعد شوية، أو كلّمنا على واتساب الأكاديمية.'
    : 'The national ID could not be saved right now. Try again shortly, or contact the academy on WhatsApp.';
}

export function AdmissionCompletionCard() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  const [visibility, setVisibility] = useState<'checking' | 'hidden' | 'open'>('checking');
  const [idValue, setIdValue] = useState('');
  const [idState, setIdState] = useState<IdState>('idle');
  // Whether the academy already holds this student's national ID. null means the
  // answer is still unknown: while it is null the card shows neither the field
  // nor the saved notice, so a student who already saved a number never sees the
  // field painted and then taken away. Every path that cannot get an answer sets
  // false, so the card can never sit in the unknown state.
  const [idSaved, setIdSaved] = useState<boolean | null>(null);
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

  // The card used to offer the field to a student who had already saved a number,
  // and a second save answered 409, which the card could only read as "under
  // review". The function answers one boolean for this and never the number, so
  // a saved student sees that it is saved instead of the field.
  useEffect(() => {
    let cancelled = false;
    // Every path out of this effect sets an answer: an unknown answer would leave
    // the card showing neither the field nor the notice.
    if (visibility !== 'open' || !supabase || !user?.id) {
      setIdSaved(false);
      return;
    }
    setIdSaved(null);
    supabase.functions
      .invoke('student-national-id', { body: { student_id: user.id, action: 'state' } })
      .then(({ data, error }) => {
        if (cancelled) return;
        setIdSaved(!error && (data as { saved?: boolean } | null)?.saved === true);
      })
      .catch(() => {
        if (!cancelled) setIdSaved(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visibility, user?.id]);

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
      setIdSaved(true);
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
      // 422 is the function saying the number's own date of birth does not fit
      // the course the student is in. It writes that sentence itself, in the
      // page's language, so the card shows what it sent rather than a second
      // wording of the same fact; anything else keeps the card's own mapping.
      let said: string | null = null;
      if (status === 422) {
        try {
          const context = (error as { context?: Response }).context;
          if (context && typeof context.json === 'function') {
            const body = (await context.json()) as { message?: unknown } | null;
            if (body && typeof body.message === 'string' && body.message.trim()) said = body.message;
          }
        } catch {
          said = null;
        }
      }
      setIdError(said ?? nationalIdSaveMessage(status, isAr));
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

      {idSaved === null ? null : idSaved === true ? (
        <p className="notice" role="status">
          {isAr
            ? 'الرقم القومي محفوظ عندنا بالفعل، ومش محتاج تكتبه تاني.'
            : 'The national ID is already saved, so you do not need to enter it again.'}
        </p>
      ) : (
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
      )}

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
