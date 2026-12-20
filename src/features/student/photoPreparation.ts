// Preparing a photo before it leaves the browser.
//
// The page re-encodes what the family chose before uploading it: a phone photo
// carries its own metadata, including the GPS coordinates of the home, and
// re-encoding through a canvas drops all of it. The result is a JPEG whose
// longest edge is 1024 pixels, which is both smaller than the 2 MB the function
// accepts and enough for a portrait.
//
// The function checks the bytes again and is the authority; this module exists so
// the family is not asked to upload something the function will refuse, and so
// the refusal arrives in their own language before a slow upload.

export const ACCEPTED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_EDGE = 1024;
export const MIN_EDGE = 300;

export type Locale = 'ar' | 'en';

/** The file the picker returned, before anything is read. */
export interface ChosenFile {
  type: string;
  size: number;
}

/** Why this file cannot be used, in one sentence, or null when it can. */
export function photoFileProblem(file: ChosenFile, locale: Locale): string | null {
  const ar = locale === 'ar';
  if (!(ACCEPTED_PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return ar
      ? 'الملف ده مش صورة نقدر نقبلها. اختار صورة عادية من كاميرا الموبايل.'
      : 'This file is not an image we can accept. Choose a normal photo from the phone camera.';
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return ar
      ? 'حجم الصورة أكبر من 2 ميجابايت. اختار صورة أصغر، أو صوّرها تاني بجودة عادية.'
      : 'The photo is larger than 2 MB. Choose a smaller photo, or take it again at normal quality.';
  }
  return null;
}

/**
 * The size the photo is re-encoded to: longest edge 1024, the same ratio, and
 * never upscaled — a small photo stays the size it is, and the function's 300 px
 * minimum decides whether it is usable.
 */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!Number.isFinite(longest) || longest <= 0) return { width: 0, height: 0 };
  if (longest <= MAX_EDGE) return { width: Math.round(width), height: Math.round(height) };
  const scale = MAX_EDGE / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** The fourteen digits, checked before the request, with a sentence a parent can act on. */
export function nationalIdProblem(value: string, locale: Locale): string | null {
  const ar = locale === 'ar';
  const digits = value.replace(/\D/g, '');
  if (!digits) {
    return ar ? 'اكتب الرقم القومي للطالب (14 رقمًا).' : "Enter the student's national ID (14 digits).";
  }
  if (digits.length !== 14) {
    return ar
      ? 'الرقم القومي لازم يكون 14 رقم. راجع الرقم من شهادة الميلاد وجرّب تاني.'
      : 'The national ID must be 14 digits. Check it on the birth certificate and try again.';
  }
  return null;
}

/** The base64 body the function expects, from the canvas data URL. */
export function dataUrlToBase64(dataUrl: string): string | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  if (!/^data:image\/[a-z+]+;base64,/i.test(dataUrl.slice(0, comma + 1))) return null;
  const body = dataUrl.slice(comma + 1);
  return body.length > 0 ? body : null;
}

export interface PreparedPhoto {
  dataBase64: string;
  width: number;
  height: number;
}

/**
 * Read the chosen file, draw it into a canvas at the target size and take the
 * JPEG back out. Re-encoding is what removes the metadata; nothing here reads or
 * forwards the original bytes.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = targetSize(bitmap.width, bitmap.height);
    if (size.width <= 0 || size.height <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const dataBase64 = dataUrlToBase64(dataUrl);
    if (!dataBase64) return null;
    return { dataBase64, width: size.width, height: size.height };
  } finally {
    bitmap.close();
  }
}
