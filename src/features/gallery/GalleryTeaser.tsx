import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale';
import { GALLERY_PHOTOS } from '../academy-inside/InsideAcademy';

/** True when the visitor asked the system for reduced motion. */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Home teaser for the photo page: one photograph from the gallery that changes
 * on a slow timer, and the owner's button under it.
 *
 * With prefers-reduced-motion the rotation never starts and the first
 * photograph stays put; the image is still there and the button still works.
 * Existing classes only (.section, .wrap, .intro-copy, .program-card, .button).
 */
export function GalleryTeaser() {
  const { locale, href } = useLocale();
  const isAr = locale === 'ar';
  const reduced = usePrefersReducedMotion();
  const photos = GALLERY_PHOTOS;
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduced || photos.length < 2) return;
    const id = window.setInterval(() => setIndex((current) => (current + 1) % photos.length), 5000);
    return () => window.clearInterval(id);
  }, [reduced, photos.length]);

  if (photos.length === 0) return null;
  const photo = photos[index % photos.length];

  return (
    <section className="section wrap">
      <h2>{isAr ? 'لقطات من أنشطتنا' : 'Moments from our activities'}</h2>
      <p className="intro-copy">
        {isAr
          ? 'صور من داخل الفروع، والاختبارات ومراجعة المشاريع، ومبادرة قادة الغد.'
          : 'Photographs from inside the branches, from exams and project review, and from Tomorrow\u2019s Leaders.'}
      </p>
      <figure className="program-card" style={{ margin: '22px 0 0', padding: 14 }}>
        <img
          src={photo.src}
          alt={photo.alt[locale]}
          loading="lazy"
          decoding="async"
          style={{ width: '100%', height: 'auto', borderRadius: 12, display: 'block' }}
        />
      </figure>
      <p style={{ marginTop: 20 }}>
        <Link className="button button-blue" to={href('/gallery')}>
          {isAr ? 'شاهد لقطات عن طلابنا وأنشطتنا' : 'See moments from our students and activities'}{' '}
          <span aria-hidden="true">→</span>
        </Link>
      </p>
    </section>
  );
}
