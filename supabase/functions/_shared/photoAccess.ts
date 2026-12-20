// Who may see a student's photo, and who may upload one.
//
// This is the single decision point for D8 (approved registration plan rev 7,
// section 3). The proposal — administrator, the student themselves, and the
// trainer assigned to the student's group; supervisors not by default — lives in
// PHOTO_VIEWERS below. When the owner decides, only that table changes: every
// caller in the system asks mayViewPhoto(), and nothing else reads a role to
// answer the question.
//
// The upload is narrower on purpose: the student uploads their own photo, from
// their own page, after approval. Nobody uploads a photo for someone else.

export interface PhotoViewerFacts {
  /** Holds the admin role. */
  isAdmin: boolean;
  /** The caller is the student whose photo this is. */
  isSelf: boolean;
  /** The caller is a trainer assigned to a group the student is enrolled in. */
  isTrainerOfGroup: boolean;
}

/**
 * D8 interim safe default: admin only. The student still uploads their own
 * photo; viewing is admin-only until the owner decides. Change these three
 * flags when the owner answers, and nothing else.
 */
export const PHOTO_VIEWERS = {
  admin: true,
  self: false,
  trainerOfGroup: false,
} as const;

export function mayViewPhoto(facts: PhotoViewerFacts): boolean {
  if (facts.isAdmin && PHOTO_VIEWERS.admin) return true;
  if (facts.isSelf && PHOTO_VIEWERS.self) return true;
  if (facts.isTrainerOfGroup && PHOTO_VIEWERS.trainerOfGroup) return true;
  return false;
}

/** Only the student themselves uploads their photo. */
export function mayUploadPhoto(facts: { isSelf: boolean }): boolean {
  return facts.isSelf;
}
