/**
 * The registration preview route.
 *
 * Owner decision 2026-12-20: the registration form is reviewed on a protected
 * administrator-only route while the public intake stays closed. The route is
 * not a way round the gate: it never reads or writes `admissions_config`, it
 * never calls the admissions function, and it writes nothing anywhere. It exists
 * to show the four steps and their states to the people who review them.
 *
 * Everything that decides who may see it lives here, so the rule is tested
 * directly rather than inferred from the page.
 */

/** The path the preview lives at, without a locale prefix. */
export const PREVIEW_REGISTRATION_PATH = '/preview/registration';

/** The role that may open it. One role, named once. */
export const PREVIEW_ALLOWED_ROLE = 'admin';

/** The directive the preview route always carries. */
export const PREVIEW_ROBOTS = 'noindex, nofollow';

export interface PreviewAccessInput {
  /** Signed in at all. */
  signedIn: boolean;
  /** Every role the session holds; an account can hold more than one. */
  roles: readonly string[];
}

/**
 * Who may open the preview: an administrator, nobody else. A visitor who is not
 * signed in, or is signed in without the role, must see the same page they would
 * see for any address that does not exist, so the route is not advertised by its
 * own refusal.
 */
export function mayUsePreviewRoute({ signedIn, roles }: PreviewAccessInput): boolean {
  if (!signedIn) return false;
  return roles.includes(PREVIEW_ALLOWED_ROLE);
}

/**
 * Whether a submission from the preview may reach the application function. It
 * never may: the preview walks the form, it does not send an application. Kept
 * as a named rule so a test can hold it, and so nobody "fixes" the preview by
 * making it post.
 */
export function previewSendsApplication(): boolean {
  return false;
}

/** The line the preview states on screen, in the language it is open in. */
export function previewNotice(locale: string): string {
  return locale === 'ar'
    ? 'وضع معاينة للإدارة: الشاشات والخطوات زي ما هي، وأي بيانات تتكتب هنا تجريبية ومش بتتحفظ ولا بتتبعت.'
    : 'Administrator preview: the screens and steps are the real ones; anything typed here is test data, is not saved and is not sent.';
}

/** What the preview shows when the visitor reaches the last step. */
export function previewReceipt(locale: string): string {
  return locale === 'ar'
    ? 'وصلت لآخر خطوة بنجاح. دي معاينة، فمفيش طلب اتسجل ولا اتبعت لأي مكان.'
    : 'You reached the last step successfully. This is a preview, so no application was saved and nothing was sent anywhere.';
}
