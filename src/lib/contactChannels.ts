/**
 * The academy's public contact channels (owner-approved 2026-12-16).
 *
 * One source for every surface that shows them — header, footer, programme
 * pages, admissions, the call request and certificate verification — so the
 * destinations cannot drift apart. These are plain links placed on the site's
 * existing components and classes; no new component or styling system.
 *
 * The number and the page are the owner's own published values:
 *   WhatsApp  +20 106 254 0164  ->  https://wa.me/201062540164
 *   Facebook  https://www.facebook.com/TKA.Egypt
 */

export const WHATSAPP_NUMBER = '201062540164';
export const WHATSAPP_DISPLAY = '+20 106 254 0164';
export const FACEBOOK_URL = 'https://www.facebook.com/TKA.Egypt';

/**
 * The academy's email address.
 *
 * Owner instruction 2026-12-23: the email joins Facebook and WhatsApp as a
 * contact channel on the site, in the contact card at the bottom of the About
 * page. It is kept here with the other two so the address has one home and a
 * change of mailbox is one edit, not a search.
 */
export const CONTACT_EMAIL = 'info@tka-egypt.com';

export const CONTACT_EMAIL_HREF = `mailto:${CONTACT_EMAIL}`;

/** A wa.me link with a message the visitor can send as written. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export type ContactTopic = 'general' | 'registration' | 'certificate';

const MESSAGES: Record<ContactTopic, { ar: string; en: string }> = {
  general: {
    ar: 'السلام عليكم، عايز أستفسر عن برامج أكاديمية TKA Egypt.',
    en: 'Hello, I would like to ask about TKA Egypt programmes.',
  },
  registration: {
    ar: 'السلام عليكم، عايز أعرف إزاي أسجّل في أكاديمية TKA Egypt.',
    en: 'Hello, I would like to know how to register at TKA Egypt.',
  },
  certificate: {
    ar: 'السلام عليكم، عايز أتحقق من شهادة صادرة من أكاديمية TKA Egypt.',
    en: 'Hello, I would like to verify a certificate issued by TKA Egypt.',
  },
};

export function whatsappUrlFor(topic: ContactTopic, locale: 'ar' | 'en'): string {
  return whatsappUrl(MESSAGES[topic][locale]);
}

export const CONTACT_LABELS = {
  whatsapp: { ar: 'واتساب', en: 'WhatsApp' },
  facebook: { ar: 'فيسبوك', en: 'Facebook' },
  whatsappAria: {
    ar: 'تواصل مع الأكاديمية على واتساب',
    en: 'Contact the academy on WhatsApp',
  },
  facebookAria: {
    ar: 'صفحة الأكاديمية على فيسبوك',
    en: 'The academy page on Facebook',
  },
} as const;
