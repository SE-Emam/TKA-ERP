import type { ReactNode } from 'react';
import {
  ProgramsPage,
  ProgramDetailPage,
  AdmissionsPage,
  PrivacyPage,
  programs,
} from './publicPages';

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
  { path: '/privacy', label: 'Privacy', title: 'Privacy', element: <PrivacyPage /> },
];

export const authenticatedRoutes: AppRoute[] = [];
