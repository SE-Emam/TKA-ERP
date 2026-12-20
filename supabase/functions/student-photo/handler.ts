// Request handling for student-photo, kept free of Deno APIs so the unit tests
// can drive the real checks.
//
// Two actions, both behind a signed-in caller:
//   * upload — the student's own photo, verified from the bytes themselves (type,
//     size, dimensions), stored in the private bucket under a key that says
//     nothing about the child;
//   * view — a 60-second signed URL, issued only after the visibility question is
//     answered by the one place that answers it (_shared/photoAccess.ts, D8).
//
// Nothing here returns a storage path to a caller who may not see the photo, and
// no response carries the object key: a signed URL expires, a key would not.

import { checkPhoto, extensionFor, type PhotoProblem } from '../_shared/imageBytes.ts';
import { mayUploadPhoto, mayViewPhoto } from '../_shared/photoAccess.ts';

export type Locale = 'ar' | 'en';

export const PHOTO_MESSAGES: Record<PhotoProblem, Record<Locale, string>> = {
  empty: {
    ar: 'الملف فاضي. اختار صورة تانية من الموبايل وجرّب تاني.',
    en: 'The file is empty. Choose another photo from your phone and try again.',
  },
  type: {
    ar: 'الملف ده مش صورة نقدر نقبلها. اختار صورة عادية من كاميرا الموبايل وجرّب تاني.',
    en: 'This file is not an image we can accept. Choose a normal photo from the phone camera and try again.',
  },
  size: {
    ar: 'حجم الصورة أكبر من 2 ميجابايت. صوّرها تاني بجودة عادية أو اختار صورة أصغر.',
    en: 'The photo is larger than 2 MB. Take it again at normal quality, or choose a smaller photo.',
  },
  dimensions: {
    ar: 'أبعاد الصورة غير مناسبة. لازم تكون 300 بكسل على الأقل من كل اتجاه، وصورة الموبايل العادية بتنفع.',
    en: 'The photo dimensions do not fit. It must be at least 300 pixels each way; a normal phone photo is fine.',
  },
  unreadable: {
    ar: 'مش قادرين نقرا الصورة. جرّب صورة تانية من الموبايل.',
    en: 'The photo could not be read. Try another photo from your phone.',
  },
};

export const NO_PHOTO: Record<Locale, string> = {
  ar: 'مفيش صورة محفوظة للطالب ده.',
  en: 'No photo is stored for this student.',
};

export const NOT_ALLOWED: Record<Locale, string> = {
  ar: 'مش مسموح لك تشوف الصورة دي.',
  en: 'You are not allowed to see this photo.',
};

const UUID = /^[0-9a-fA-F-]{36}$/;
const MAX_BASE64 = Math.ceil((2 * 1024 * 1024) * 4 / 3) + 16;

export interface PhotoFacts {
  isAdmin: boolean;
  isTrainerOfGroup: boolean;
}

export interface PhotoDeps {
  configured: boolean;
  authenticate: (req: Request) => Promise<{ id: string; token: string } | null>;
  /** The caller's standing towards this student; null when the student is unknown. */
  readFacts: (callerId: string, studentId: string) => Promise<PhotoFacts | null>;
  storePhoto: (args: { key: string; bytes: Uint8Array; contentType: string }) => Promise<boolean>;
  removePhoto: (key: string) => Promise<void>;
  readMedia: (studentId: string) => Promise<{ objectKey: string } | null>;
  writeMedia: (args: {
    studentId: string;
    objectKey: string;
    contentType: string;
    byteSize: number;
    width: number;
    height: number;
    uploadedBy: string;
    previousKey: string | null;
  }) => Promise<boolean>;
  signPhoto: (objectKey: string) => Promise<string | null>;
  logCode: (code: string) => void;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function decodeBase64(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function randomKeySuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createStudentPhotoHandler(deps: PhotoDeps) {
  return async function handle(req: Request): Promise<Response> {
    const wantsEnglish =
      (req.headers.get('x-locale') ?? '').toLowerCase() === 'en' ||
      new URL(req.url).searchParams.get('locale') === 'en';
    const locale: Locale = wantsEnglish ? 'en' : 'ar';

    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!deps.configured) {
      deps.logCode('config_missing');
      return json({ error: 'unavailable' }, 503);
    }

    let caller: { id: string; token: string } | null = null;
    try {
      caller = await deps.authenticate(req);
    } catch {
      caller = null;
    }
    if (!caller) return json({ error: 'unauthorised' }, 401);

    let body: { action?: unknown; studentId?: unknown; dataBase64?: unknown };
    try {
      body = (await req.json()) as { action?: unknown; studentId?: unknown; dataBase64?: unknown };
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    const action = typeof body.action === 'string' ? body.action : '';
    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    if (!UUID.test(studentId)) return json({ error: 'invalid_fields' }, 400);

    const facts = await deps.readFacts(caller.id, studentId);
    if (!facts) return json({ error: 'not_found' }, 404);
    const viewerFacts = { ...facts, isSelf: caller.id === studentId };

    if (action === 'upload') {
      if (!mayUploadPhoto({ isSelf: viewerFacts.isSelf })) {
        deps.logCode('upload_not_self');
        return json({ error: 'not_allowed', message: NOT_ALLOWED[locale] }, 403);
      }

      const encoded = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
      if (!encoded) return json({ error: 'photo_missing' }, 400);
      if (encoded.length > MAX_BASE64) {
        deps.logCode('photo_size');
        return json(
          { error: 'photo_invalid', problem: 'size', message: PHOTO_MESSAGES.size[locale] },
          413,
        );
      }
      const bytes = decodeBase64(encoded);
      if (!bytes) return json({ error: 'photo_invalid', problem: 'unreadable' }, 400);

      // The bytes decide, not the declared type and not the file name.
      const check = checkPhoto(bytes);
      if (!check.ok || !check.type || !check.width || !check.height) {
        const problem: PhotoProblem = check.problem ?? 'unreadable';
        deps.logCode(`photo_${problem}`);
        const status = problem === 'size' ? 413 : problem === 'type' ? 415 : 422;
        return json(
          { error: 'photo_invalid', problem, message: PHOTO_MESSAGES[problem][locale] },
          status,
        );
      }

      const key = `students/${studentId}/${randomKeySuffix()}.${extensionFor(check.type)}`;
      const stored = await deps.storePhoto({ key, bytes, contentType: check.type });
      if (!stored) {
        deps.logCode('store_failed');
        return json({ error: 'unavailable' }, 503);
      }

      const previous = await deps.readMedia(studentId);
      const written = await deps.writeMedia({
        studentId,
        objectKey: key,
        contentType: check.type,
        byteSize: check.byteSize,
        width: check.width,
        height: check.height,
        uploadedBy: caller.id,
        previousKey: previous?.objectKey ?? null,
      });
      if (!written) {
        // The row is the record of what is stored: without it the object is an
        // orphan, so remove it rather than leave a file nobody can find.
        await deps.removePhoto(key);
        deps.logCode('media_write_failed');
        return json({ error: 'unavailable' }, 503);
      }
      if (previous && previous.objectKey !== key) {
        await deps.removePhoto(previous.objectKey);
      }

      return json({ status: 'uploaded' }, 200);
    }

    if (action === 'view') {
      if (!mayViewPhoto(viewerFacts)) {
        deps.logCode('view_not_allowed');
        return json({ error: 'not_allowed', message: NOT_ALLOWED[locale] }, 403);
      }
      const media = await deps.readMedia(studentId);
      if (!media) return json({ error: 'no_photo', message: NO_PHOTO[locale] }, 404);
      const url = await deps.signPhoto(media.objectKey);
      if (!url) {
        deps.logCode('sign_failed');
        return json({ error: 'unavailable' }, 503);
      }
      return json({ url, expiresInSeconds: 60 }, 200);
    }

    return json({ error: 'invalid_action' }, 400);
  };
}
