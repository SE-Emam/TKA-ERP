import { useLocale } from '../../i18n/locale';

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
  /**
   * Set on a set that mixes portrait and landscape files. Every photo in the
   * set then gets the same 4:3 frame, so a tall photo cannot push its row out
   * of line with the rest. Sets whose photos share one ratio keep the natural
   * height they had.
   */
  uniformFrame?: boolean;
}

export interface Testimonial {
  /** The name exactly as it appears on the public post. */
  name: string;
  quote: { ar: string; en: string };
  /** The public post the quote came from. */
  sourceUrl: string;
}

/** Emam's six categories, in his order. Photos arrive as data. */
export const PHOTO_CATEGORIES: PhotoCategory[] = [
  {
    id: 'branches',
    title: { ar: 'من داخل الفروع', en: 'From inside the branches' },
    intro: {
      ar: 'صور متنوعة من داخل بعض فروع الأكاديمية.',
      en: 'Photographs from inside some of the academy branches.',
    },
    photos: [
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/branches-1.webp',
        alt: { ar: 'مدربة تشرح لطلاب الأكاديمية داخل أحد الفروع وهم جالسون حول طاولة', en: 'A trainer teaching academy students seated around a table inside a branch' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/branches-2.webp',
        alt: { ar: 'طلاب الأكاديمية يعملون على أجهزة لابتوب داخل أحد الفروع بإشراف المدربة', en: 'Academy students working on laptops inside a branch with their trainer' },
      },
    ],
  },
  {
    id: 'exams-projects',
    title: { ar: 'الاختبارات ومراجعة المشاريع', en: 'Exams and project review' },
    intro: {
      ar: 'طلابنا أثناء تأدية الاختبارات ومراجعة المشاريع',
      en: 'Our students taking exams and reviewing their projects.',
    },
    photos: [
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-1.webp',
        alt: { ar: 'طالب يعرض مشروعه على جهاز لابتوب أثناء مراجعة المشاريع', en: 'A student presenting his project on a laptop during project review' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-2.webp',
        alt: { ar: 'طلاب الأكاديمية أثناء تأدية اختبار كتابي', en: 'Academy students taking a written exam' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-3.webp',
        alt: { ar: 'طلاب يركزون في تأدية الاختبار بإشراف المدربة', en: 'Students concentrating on their exam supervised by a trainer' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-4.webp',
        alt: { ar: 'طلاب يراجعون أوراقهم أثناء الاختبار', en: 'Students reviewing their papers during an exam' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-5.webp',
        alt: { ar: 'طالب يعمل على مشروعه على جهاز لابتوب أثناء المراجعة', en: 'A student working on his project on a laptop during review' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-6.webp',
        alt: { ar: 'طالبات وطلاب أثناء تأدية الاختبارات داخل الأكاديمية', en: 'Students taking exams inside the academy' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-7.webp',
        alt: { ar: 'صورة من الاختبارات ومراجعة المشاريع داخل الأكاديمية', en: 'Photograph from exams and project review inside the academy' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/exams-8.webp',
        alt: { ar: 'صورة من الاختبارات ومراجعة المشاريع داخل الأكاديمية', en: 'Photograph from exams and project review inside the academy' },
      },
    ],
  },
  {
    id: 'tomorrows-leaders',
    // one portrait (leaders-1) among landscape photographs: frame them all
    uniformFrame: true,
    title: {
      ar: 'مبادرة قادة الغد — المشاركة المجتمعية',
      en: "Tomorrow\u2019s Leaders \u2014 community participation",
    },
    intro: {
      ar: 'المشاركة المجتمعية في نشر العلم والبرمجة داخل قرى محافظة الشرقية بالتعاون مع الإعلامي القدير طارق علام',
      en: 'Community participation in spreading knowledge and programming across the villages of Sharqia governorate, in cooperation with media presenter Tarek Allam.',
    },
    photos: [
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-1.webp',
        alt: { ar: 'صورة جماعية للمشاركين في مبادرة قادة الغد أمام أحد مقار الفعالية', en: 'Group photograph of Tomorrows Leaders participants outside a venue' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-2.webp',
        alt: { ar: 'محاضرة توعوية للأطفال والأسر ضمن مبادرة قادة الغد في إحدى قرى الشرقية', en: 'A community session for children and families during Tomorrows Leaders in a Sharqia village' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-3.webp',
        alt: { ar: 'طفلة تتعلم على جهاز لوحي بإشراف مدربة ضمن مبادرة قادة الغد', en: 'A girl learning on a tablet with a trainer during Tomorrows Leaders' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-4.webp',
        alt: { ar: 'مدربة تشرح لطفلتين على جهاز لوحي ضمن مبادرة قادة الغد', en: 'A trainer teaching two girls on a tablet during Tomorrows Leaders' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-5.webp',
        alt: { ar: 'أطفال وأسر يحضرون جلسة تعليمية ضمن مبادرة قادة الغد', en: 'Children and families attending a learning session during Tomorrows Leaders' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-6.webp',
        alt: { ar: 'مدربة تتابع تعلم أطفال على جهاز لوحي ضمن مبادرة قادة الغد', en: 'A trainer guiding children learning on a tablet during Tomorrows Leaders' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-7.webp',
        alt: { ar: 'صورة من مبادرة قادة الغد داخل قرى الشرقية', en: 'Photograph from Tomorrows Leaders in a Sharqia village' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-8.webp',
        alt: { ar: 'صورة من مبادرة قادة الغد داخل قرى الشرقية', en: 'Photograph from Tomorrows Leaders in a Sharqia village' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-9.webp',
        alt: { ar: 'صورة من مبادرة قادة الغد داخل قرى الشرقية', en: 'Photograph from Tomorrows Leaders in a Sharqia village' },
      },
      {
        src: 'https://titldgxwiinqnlpkasbe.supabase.co/storage/v1/object/public/academy-photos/gallery/leaders-10.webp',
        alt: { ar: 'صورة من مبادرة قادة الغد داخل قرى الشرقية', en: 'Photograph from Tomorrows Leaders in a Sharqia village' },
      },
    ],
  },
  {
    id: 'mobile-workshops',
    title: { ar: 'ورش الموبايل: روبوتات وأردوينو', en: 'Mobile workshops: robotics and Arduino' },
    intro: { ar: 'لقطات من ورش الموبايل في الروبوتات والأردوينو.', en: 'Snapshots from the mobile workshops on robotics and Arduino.' },
    photos: [],
  },
  {
    id: 'sharqia-club-grant',
    title: { ar: 'منحة نادي الشرقية الرياضي', en: 'The Sharqia Sporting Club grant' },
    intro: { ar: 'صور متنوعة من منحة نادي الشرقية الرياضي.', en: 'Photographs from the Sharqia Sporting Club grant.' },
    photos: [],
  },
  {
    id: 'we-grant',
    title: { ar: 'منحة شركة We لأبناء العاملين', en: 'The We grant for employees\u2019 children' },
    intro: { ar: 'لقطات من منحة شركة We لأبناء العاملين.', en: 'Snapshots from the We grant for employees\u2019 children.' },
    photos: [],
  },
  {
    id: 'outstanding-students',
    title: { ar: 'طلاب متميزون حصلوا على جوائز تقدير', en: 'Outstanding students who received appreciation awards' },
    intro: { ar: 'صور لبعض الطلاب المتميزين الذين حصلوا على جوائز تقدير.', en: 'Photographs of some of our outstanding students who received appreciation awards.' },
    photos: [],
  },
];

/** Every photograph that has one, for the home teaser. */
export const GALLERY_PHOTOS: PhotoItem[] = PHOTO_CATEGORIES.flatMap((category) => category.photos);

/** Written social proof, from posts Emam documents. Empty until then. */
export const TESTIMONIALS: Testimonial[] = [];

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
            /* Height used to follow each file, so a portrait in the set made
               the grid step. A uniformFrame set gets one 4:3 box per photo;
               contain keeps the whole image visible, and the page-colour mat
               makes the few that do not fill the box read as deliberate. */
            style={{
              width: '100%',
              display: 'block',
              borderRadius: 12,
              ...(category.uniformFrame
                ? { aspectRatio: '4 / 3', objectFit: 'contain' as const, background: 'var(--paper)' }
                : null),
            }}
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

/**
 * Renders nothing at all while every block is empty, so the page is never a
 * half-built shell. Drop photos or quotes into the arrays above and the
 * matching block appears; no layout change is needed.
 */
export function InsideAcademy({ showIntro = true }: { showIntro?: boolean } = {}) {
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  const photoCategories = PHOTO_CATEGORIES.filter((category) => category.photos.length > 0);
  const hasMaterial = photoCategories.length > 0 || TESTIMONIALS.length > 0;

  // With no photographs or quotes yet, the area is not a shell: it is
  // the one social-proof line the owner authorised, with its source beside it.
  if (!hasMaterial) return null;

  return (
    <>
      {showIntro && (
        <section className="section wrap">
          <h2>{isAr ? 'صور ومواقف من الأكاديمية.' : 'Photographs and moments from the academy.'}</h2>
        </section>
      )}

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


    </>
  );
}
