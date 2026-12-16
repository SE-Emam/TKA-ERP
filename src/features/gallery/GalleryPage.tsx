import { useLocale } from '../../i18n/locale';
import { InsideAcademy } from '../academy-inside/InsideAcademy';

/**
 * The academy photo page (owner order 2026-12-16).
 *
 * It is a page banner plus the existing InsideAcademy blocks, so every class
 * on it already belongs to the design system: .page-banner, .section, .wrap,
 * .program-grid, .program-card, .intro-copy. The photographs, their headings
 * and their intros live in InsideAcademy.tsx; nothing is generated here.
 */
export function GalleryPage() {
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{isAr ? 'لقطات من أنشطتنا' : 'Moments from our activities'}</h1>
          <p>
            {isAr
              ? 'صور من داخل الفروع، والاختبارات ومراجعة المشاريع، ومبادرة قادة الغد.'
              : 'Photographs from inside the branches, from exams and project review, and from Tomorrow\u2019s Leaders.'}
          </p>
        </div>
      </section>
      <InsideAcademy showIntro={false} />
    </>
  );
}
