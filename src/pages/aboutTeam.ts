// The academy's management roster, in one place.
//
// Owner instruction (2026-12-18): the team list is one data structure, rendered
// by the card at the bottom of the about page. Replacing a name or a role is a
// single edit here; the page itself never changes.
//
// Names are exactly as the owner wrote them: nothing is expanded, corrected,
// re-spelled or invented. Honorifics are his: م. / أ. / د. / الأستاذ.
//
// No photographs. The roster changes with competence, so a photo would be a
// claim the page cannot keep; the owner's own portrait and title stay where they
// already are, in his message card above, untouched.
export interface AboutTeamMember {
  /** Stable key for React; not shown. */
  id: string;
  /** Exactly as the owner wrote it. */
  name: string;
  honorific: string;
  roleAr: string;
  roleEn: string;
}

export const ABOUT_TEAM: AboutTeamMember[] = [
  {
    id: 'tech-makers',
    name: 'هبه جمال',
    honorific: 'م.',
    roleAr: 'مدير تك ميكرز',
    roleEn: 'Tech Makers Manager',
  },
  {
    id: 'tech-english',
    name: 'ساره عبد المنعم',
    honorific: 'أ.',
    roleAr: 'مدير تك إنجلش',
    roleEn: 'Tech English Manager',
  },
  {
    id: 'techno-math',
    name: 'هايدي احمد',
    honorific: 'أ.',
    roleAr: 'مدير تكنو ماث',
    roleEn: 'Techno Math Manager',
  },
  {
    id: 'follow-up',
    name: 'روداينا',
    honorific: 'أ.',
    roleAr: 'مدير المتابعة والاتصال',
    roleEn: 'Follow-up and Communication Manager',
  },
  {
    id: 'quality',
    name: 'الشيماء حسيني',
    honorific: 'م.',
    roleAr: 'مدير عام الجودة والاعتماد',
    roleEn: 'Director of Quality and Accreditation',
  },
  {
    id: 'general-manager',
    name: 'مي زمزم',
    honorific: 'د.',
    roleAr: 'المدير العام',
    roleEn: 'General Manager',
  },
  {
    id: 'external-contracts',
    name: 'وائل محمد',
    honorific: 'الأستاذ',
    roleAr: 'مدير التعاقدات الخارجية',
    roleEn: 'External Contracts Manager',
  },
];
