// What actually arrived in a photo upload.
//
// The page re-encodes a chosen photo before it uploads it (a phone photo carries
// its own metadata, including GPS coordinates, and re-encoding drops it). This
// module is the function's own check of the bytes that did arrive: the type from
// the magic bytes, the size from the file length, and the dimensions from the
// image header. A declared content type or a file name is never trusted.
//
// Approved registration plan rev 7 (2026-12-20), section 3.

export type PhotoType = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MIN_PHOTO_EDGE = 300;
export const MAX_PHOTO_EDGE = 4096;

export type PhotoProblem = 'empty' | 'type' | 'size' | 'dimensions' | 'unreadable';

export interface PhotoCheck {
  ok: boolean;
  type?: PhotoType;
  width?: number;
  height?: number;
  byteSize: number;
  problem?: PhotoProblem;
}

/** The type from the first bytes, never from the declared content type. */
export function detectPhotoType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function be16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1];
}

function be24(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2];
}

function be32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) >>> 0) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
}

function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 8 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    // SOF0..SOF15 carry the frame size; C4 (DHT), C8 (JPG) and CC (DAC) do not.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: be16(bytes, i + 5), width: be16(bytes, i + 7) };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = be16(bytes, i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  // Signature (8) + chunk length (4) + "IHDR" (4) + width (4) + height (4).
  if (bytes.length < 24) return null;
  return { width: be32(bytes, 16), height: be32(bytes, 20) };
}

function webpSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === 'VP8X') {
    return { width: be24(bytes, 24) + 1, height: be24(bytes, 27) + 1 };
  }
  if (chunk === 'VP8 ') {
    // Lossy: 3-byte frame tag, then the 3-byte start code 9d 01 2a, then size.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return { width: be16(bytes, 26) & 0x3fff, height: be16(bytes, 28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** The dimensions the header states, or null when the header cannot be read. */
export function readPhotoSize(
  bytes: Uint8Array,
  type: PhotoType,
): { width: number; height: number } | null {
  if (type === 'image/jpeg') return jpegSize(bytes);
  if (type === 'image/png') return pngSize(bytes);
  return webpSize(bytes);
}

/**
 * Every rule in one place, so the page and the function agree and a message can
 * say which rule was missed.
 */
export function checkPhoto(bytes: Uint8Array): PhotoCheck {
  const byteSize = bytes.length;
  if (byteSize === 0) return { ok: false, byteSize, problem: 'empty' };

  const type = detectPhotoType(bytes);
  if (!type) return { ok: false, byteSize, problem: 'type' };

  if (byteSize > MAX_PHOTO_BYTES) return { ok: false, type, byteSize, problem: 'size' };

  const size = readPhotoSize(bytes, type);
  if (!size || size.width <= 0 || size.height <= 0) {
    return { ok: false, type, byteSize, problem: 'unreadable' };
  }
  if (
    size.width < MIN_PHOTO_EDGE || size.height < MIN_PHOTO_EDGE ||
    size.width > MAX_PHOTO_EDGE || size.height > MAX_PHOTO_EDGE
  ) {
    return { ok: false, type, width: size.width, height: size.height, byteSize, problem: 'dimensions' };
  }

  return { ok: true, type, width: size.width, height: size.height, byteSize };
}

/** The extension the object key carries, from the type that was verified. */
export function extensionFor(type: PhotoType): 'jpg' | 'png' | 'webp' {
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  return 'jpg';
}
