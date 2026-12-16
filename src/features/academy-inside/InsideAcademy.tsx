import { useLocale } from '../../i18n/locale';
import { FACEBOOK_URL } from '../../lib/contactChannels';

/**
 * "Inside the academy" — photo categories, written testimonials and student
 * reels (P1, owner-approved 2026-12-16).
 *
 * Every block here is a container for material Emam supplies. Until he does,
 * each block renders nothing at all: an empty area is honest, an area filled
 * with stock photos, invented students or placeholder faces is not, and a row
 * of "no photos yet" boxes reads as a half-built page.
 *
 * Rules baked into the shape of the data:
 *   - a photo needs its own alt text, in both locales, because a photo without
 *     alt text is unusable for a screen reader;
 *   - a testimonial needs the name exactly as it appears on the public post and
 *     the link it came from, so the claim can be checked;
 *   - a reel needs its source and, if the student is named, the name Emam
 *     supplies. Nothing else is generated around it: no captions invented, no
 *     thumbnails, no video produced here.
 *
 * No counts and no claims appear in the copy: the blocks name the category and
 * say nothing about how many students, which years, or how many awards.
 * Third-party logos are deliberately absent: naming a programme in text is
 * allowed, using its logo is not without a documented licence.
 *
 * Styling uses only existing site classes (.section, .wrap, .eyebrow,
 * .section-heading, .about-values, .program-grid, .program-card, .intro-copy,
 * .notice) so no new component enters the design system.
 */

export interface PhotoItem {
  /** Absolute https URL, or a bundled asset import. */
  src: string;
  /** Required: what the photo shows, per locale. */
  alt: { ar: string; en: string };
  /** Optional line shown under the photo. */
  caption?: { ar: string; en: string };
}

export interface PhotoCategory {
  id: string;
  title: { ar: string; en: string };
  intro: { ar: string; en: string };
  photos: PhotoItem[];
}

export interface Testimonial {
  /** The name exactly as it appears on the public post. */
  name: string;
  quote: { ar: string; en: string };
  /** The public post the quote came from. */
  sourceUrl: string;
}

export interface StudentReel {
  /** Video file or URL. Never produced or sourced by this codebase. */
  src: string;
  /** Optional poster frame; the only thing fetched before the visitor plays. */
  poster?: string;
  /** Only when Emam supplies it. */
  name?: string;
  /** Optional Arabic caption line, as supplied. */
  caption?: string;
}

/** Emam's six categories, in his order. Photos arrive as data. */
export const PHOTO_CATEGORIES: PhotoCategory[] = [
  {
    id: 'mobile-workshops',
    title: { ar: 'ورش الموبايل: روبوتات وأردوينو', en: 'Mobile workshops: robotics and Arduino' },
    intro: {
      ar: 'لقطات من ورش الموبايل في الروبوتات والأردوينو.',
      en: 'Snapshots from the mobile workshops on robotics and Arduino.',
    },
    photos: [],
  },
  {
    id: 'branches',
    title: { ar: 'من داخل الفروع', en: 'From inside the branches' },
    intro: {
      ar: 'صور متنوعة من داخل بعض فروع الأكاديمية.',
      en: 'Photographs from inside some of the academy branches.',
    },
    photos: [],
  },
  {
    id: 'sharqia-club-grant',
    title: { ar: 'منحة نادي الشرقية الرياضي', en: 'The Sharqia Sporting Club grant' },
    intro: {
      ar: 'صور متنوعة من منحة نادي الشرقية الرياضي.',
      en: 'Photographs from the Sharqia Sporting Club grant.',
    },
    photos: [],
  },
  {
    id: 'tomorrows-leaders',
    title: {
      ar: 'مبادرة قادة الغد مع الإعلامي طارق علام',
      en: "Tomorrow's Leaders initiative with Tarek Allam",
    },
    intro: {
      ar: 'صور متنوعة من مبادرة قادة الغد مع الإعلامي طارق علام في قرى محافظة الشرقية.',
      en: "Photographs from the Tomorrow's Leaders initiative with Tarek Allam in villages of Sharqia governorate.",
    },
    photos: [],
  },
  {
    id: 'we-grant',
    title: { ar: 'منحة شركة We لأبناء العاملين', en: 'The We grant for employees’ children' },
    intro: {
      ar: 'لقطات من منحة شركة We لأبناء العاملين.',
      en: 'Snapshots from the We grant for employees’ children.',
    },
    photos: [],
  },
  {
    id: 'outstanding-students',
    title: {
      ar: 'طلاب متميزون حصلوا على جوائز تقدير',
      en: 'Outstanding students who received appreciation awards',
    },
    intro: {
      ar: 'صور لبعض الطلاب المتميزين الذين حصلوا على جوائز تقدير.',
      en: 'Photographs of some of our outstanding students who received appreciation awards.',
    },
    photos: [],
  },
];

/**
 * The one derived claim the owner authorised from the Facebook page
 * (2026-12-16): a floor, never the precise figure, always with the page link
 * beside it so a reader can check it. It is deliberately not in the academy
 * facts band: it is a Facebook figure, not one of the academy's own claims.
 */
export const FACEBOOK_FOLLOWERS = {
  ar: 'أكثر من 11 ألف متابع على فيسبوك',
  en: 'more than 11,000 followers on Facebook',
};

/** Written social proof, from posts Emam documents. Empty until then. */
export const TESTIMONIALS: Testimonial[] = [];

/** Student reels. Empty until Emam supplies the recordings. */
export const STUDENT_REELS: StudentReel[] = [];

function PhotoGrid({ category }: { category: PhotoCategory }) {
  const { locale } = useLocale();
  return (
    <div className="program-grid">
      {category.photos.map((photo) => (
        <figure className="program-card" key={photo.src}>
          <img
            src={photo.src}
            alt={photo.alt[locale]}
            loading="lazy"
            decoding="async"
            style={{ width: '100%', height: 'auto', borderRadius: 12, display: 'block' }}
          />
          {photo.caption && (
            <p style={{ margin: '12px 0 0', color: 'var(--muted)', fontSize: 13 }}>
              {photo.caption[locale]}
            </p>
          )}
        </figure>
      ))}
    </div>
  );
}

function ReelCard({ reel }: { reel: StudentReel }) {
  const { locale } = useLocale();
  const isAr = locale === 'ar';
  return (
    <article className="program-card">
      {/*
        preload="none" is the whole point: nothing is fetched until the visitor
        presses play. No autoplay, no muted loop, no poster carousel. Native
        controls keep the keyboard and screen-reader path intact, and because
        nothing starts on its own, prefers-reduced-motion needs no extra branch.
      */}
      <video
        controls
        preload="none"
        playsInline
        poster={reel.poster}
        style={{ width: '100%', borderRadius: 12, display: 'block', background: '#0b1220' }}
      >
        <source src={reel.src} />
        {isAr
          ? 'المتصفح ده مش بيدعم تشغيل الفيديو.'
          : 'This browser cannot play the video.'}
      </video>
      {reel.name && <h3 style={{ marginTop: 14 }}>{reel.name}</h3>}
      {reel.caption && <p style={{ marginTop: 8, color: 'var(--muted)', fontSize: 13 }}>{reel.caption}</p>}
    </article>
  );
}

/**
 * Renders nothing at all while every block is empty, so the page is never a
 * half-built shell. Drop photos, quotes or reels into the arrays above and the
 * matching block appears; no layout change is needed.
 */
function FacebookProof() {
  const { locale } = useLocale();
  const isAr = locale === 'ar';
  return (
    <section className="section wrap">
      <p className="eyebrow eyebrow-blue">
        <span /> {isAr ? 'من فيسبوك' : 'FROM FACEBOOK'}
      </p>
      <p className="intro-copy">
        {FACEBOOK_FOLLOWERS[locale]}{' '}
        <a className="inline-link" href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
          {isAr ? 'صفحة TKA-Egypt على فيسبوك' : 'TKA-Egypt on Facebook'}{' '}
          <span aria-hidden="true">→</span>
        </a>
      </p>
    </section>
  );
}

export function InsideAcademy() {
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  const photoCategories = PHOTO_CATEGORIES.filter((category) => category.photos.length > 0);
  const hasMaterial =
    photoCategories.length > 0 || TESTIMONIALS.length > 0 || STUDENT_REELS.length > 0;

  // With no photographs, quotes or reels yet, the area is not a shell: it is
  // the one social-proof line the owner authorised, with its source beside it.
  if (!hasMaterial) return <FacebookProof />;

  return (
    <>
      <section className="section wrap">
        <p className="eyebrow eyebrow-blue">
          <span /> {isAr ? 'من داخل الأكاديمية' : 'INSIDE THE ACADEMY'}
        </p>
        <h2>{isAr ? 'صور ومواقف من الأكاديمية.' : 'Photographs and moments from the academy.'}</h2>
      </section>

      {photoCategories.map((category) => (
        <section className="section wrap" key={category.id}>
          <h3>{category.title[locale]}</h3>
          <p className="intro-copy">{category.intro[locale]}</p>
          <PhotoGrid category={category} />
        </section>
      ))}

      {TESTIMONIALS.length > 0 && (
        <section className="section wrap">
          <h3>{isAr ? 'آراء أولياء الأمور والطلاب' : 'What parents and students say'}</h3>
          <div className="program-grid">
            {TESTIMONIALS.map((item) => (
              <article className="program-card" key={item.sourceUrl}>
                <p style={{ margin: 0, color: 'var(--ink)', fontSize: 15 }}>{item.quote[locale]}</p>
                <p style={{ margin: '14px 0 0', fontSize: 13, fontWeight: 700 }}>{item.name}</p>
                <a
                  className="inline-link"
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ marginTop: 10 }}
                >
                  {isAr ? 'المنشور الأصلي' : 'Original post'} <span aria-hidden="true">→</span>
                </a>
              </article>
            ))}
          </div>
        </section>
      )}

      {STUDENT_REELS.length > 0 && (
        <section className="section wrap">
          <h3>{isAr ? 'طلاب بيتكلموا' : 'Students in their own words'}</h3>
          <div className="program-grid">
            {STUDENT_REELS.map((reel) => (
              <ReelCard reel={reel} key={reel.src} />
            ))}
          </div>
        </section>
      )}

      <FacebookProof />
    </>
  );
}
