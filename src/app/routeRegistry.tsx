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

/**
 * One route per programme the owner has made visible.
 *
 * A programme marked `visible: false` keeps its content and its copy in the
 * repository, but it has no address: the direct URL answers the site's
 * not-found screen in both languages, no list links to it, and the sitemap
 * never lists it. Owner decision 2026-12-21, which supersedes the 2026-12-17
 * decision to keep the two pages live and out of the index only. Re-showing a
 * programme is one flip of its `visible` flag.
 */
export const programRoutes: AppRoute[] = programs
  .filter((p) => p.visible !== false)
  .map((p) => ({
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
