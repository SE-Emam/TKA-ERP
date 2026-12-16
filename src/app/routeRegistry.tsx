import type { ReactNode } from 'react';
import {
  ProgramsPage,
  ProgramDetailPage,
  AdmissionsPage,
  PrivacyPage,
  programs,
} from './publicPages';
import { ContactRequestPage } from '../features/contact-request/ContactRequestPage';
import { GalleryPage } from '../features/gallery/GalleryPage';

export interface AppRoute {
  path: string;
  label: string;
  title: string;
  element: ReactNode;
}

export const programRoutes: AppRoute[] = programs.map((p) => ({
  path: `/${p.id}`,
  label: p.title.en,
  title: p.title.en,
  element: <ProgramDetailPage programId={p.id} />,
}));

export const publicRoutes: AppRoute[] = [
  { path: '/programs', label: 'Programs', title: 'Programs', element: <ProgramsPage /> },
  ...programRoutes,
  { path: '/admissions', label: 'Admissions', title: 'Admissions', element: <AdmissionsPage /> },
  {
    path: '/contact-request',
    label: 'Request a call',
    title: 'Request a call',
    element: <ContactRequestPage />,
  },
  { path: '/gallery', label: 'Gallery', title: 'Gallery', element: <GalleryPage /> },
  { path: '/privacy', label: 'Privacy', title: 'Privacy', element: <PrivacyPage /> },
];

// Intentionally empty. Every authenticated surface is served by a single
// wildcard workspace route per role (/student/*, /trainer/*, /guardian/*,
// /supervisor/*, /admin/*) guarded by ProtectedRoute, and the inner pages are
// listed in src/features/workspaces/RoleWorkspace.tsx. Adding entries here
// would create a second, unguarded way into the same screens, so keep this
// list empty unless a new role-scoped surface is introduced deliberately.
export const authenticatedRoutes: AppRoute[] = [];
