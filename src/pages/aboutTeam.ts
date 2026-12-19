// The academy's management roster, in one place.
//
// Owner instruction (2026-12-18): the team list is one data structure, rendered
// by the card at the bottom of the about page. Replacing a name or a role is a
// single edit here; the page itself never changes.
//
// Owner instruction (2026-12-19): the Arabic page is Arabic throughout and the
// English page is English throughout, so every member carries both. The Arabic
// names and honorifics are exactly as the owner wrote them: nothing is expanded,
// corrected, re-spelled or invented. The English names are transliterations
// supplied by the owner's side, not yet confirmed by the people themselves.
//
// No photographs. The roster changes with competence, so a photo would be a
// claim the page cannot keep; the owner's own portrait and title stay where they
// already are, in his message card above, untouched.
export interface AboutTeamMember {
  /** Stable key for React; not shown. */
  id: string;
  /** Exactly as the owner wrote it. */
  nameAr: string;
  /** Transliteration; awaits the person's own confirmation. */
  nameEn: string;
  honorificAr: string;
  honorificEn: string;
  roleAr: string;
  roleEn: string;
}

export const ABOUT_TEAM: AboutTeamMember[] = [
  {
    id: 'tech-makers',
    nameAr: 'هبه جمال',
    nameEn: 'Heba Gamal',
    honorificAr: 'م.',
    honorificEn: 'Eng.',
    roleAr: 'مدير تك ميكرز',
    roleEn: 'Tech Makers Manager',
  },
  {
    id: 'tech-english',
    nameAr: 'ساره عبد المنعم',
    nameEn: 'Sara Abdel Moneim',
    honorificAr: 'أ.',
    honorificEn: 'Ms.',
    roleAr: 'مدير تك إنجلش',
    roleEn: 'Tech English Manager',
  },
  {
    id: 'techno-math',
    nameAr: 'هايدي احمد',
    nameEn: 'Haidy Ahmed',
    honorificAr: 'أ.',
    honorificEn: 'Ms.',
    roleAr: 'مدير تكنو ماث',
    roleEn: 'Techno Math Manager',
  },
  {
    id: 'follow-up',
    nameAr: 'روداينا',
    nameEn: 'Rodaina',
    honorificAr: 'أ.',
    honorificEn: 'Ms.',
    roleAr: 'مدير المتابعة والاتصال',
    roleEn: 'Follow-up and Communication Manager',
  },
  {
    id: 'quality',
    nameAr: 'الشيماء حسيني',
    nameEn: 'Alshimaa Husseini',
    honorificAr: 'م.',
    honorificEn: 'Eng.',
    roleAr: 'مدير عام الجودة والاعتماد',
    roleEn: 'Director of Quality and Accreditation',
  },
  {
    id: 'general-manager',
    nameAr: 'مي زمزم',
    nameEn: 'Mai Zamzam',
    honorificAr: 'د.',
    honorificEn: 'Dr.',
    roleAr: 'المدير العام',
    roleEn: 'General Manager',
  },
  {
    id: 'external-contracts',
    nameAr: 'وائل محمد',
    nameEn: 'Wael Mohamed',
    honorificAr: 'الأستاذ',
    honorificEn: 'Mr.',
    roleAr: 'مدير التعاقدات الخارجية',
    roleEn: 'External Contracts Manager',
  },
];
