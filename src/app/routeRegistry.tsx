import type { ReactNode } from 'react';

export interface AppRoute {
  path: string;
  label: string;
  title: string;
  element: ReactNode;
}

function RoutePlaceholder({ title }: { title: string }) {
  return (
    <>
      <section className="page-banner">
        <div className="wrap">
          <h1>{title}</h1>
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <p className="form-footnote">This page is not active yet. Its content and workflow will be added in the assigned delivery phase.</p>
        </div>
      </section>
    </>
  );
}

export const programRoutes: AppRoute[] = [
  { path: '/tech-makers', label: 'Tech Makers', title: 'Tech Makers', element: <RoutePlaceholder title="Tech Makers" /> },
  { path: '/techno-math', label: 'Techno Math', title: 'Techno Math', element: <RoutePlaceholder title="Techno Math" /> },
  { path: '/tech-english', label: 'Tech English', title: 'Tech English', element: <RoutePlaceholder title="Tech English" /> },
  { path: '/digitalization', label: 'Digitalization', title: 'Digitalization', element: <RoutePlaceholder title="Digitalization" /> },
  { path: '/free-courses', label: 'Free Courses', title: 'Free Courses', element: <RoutePlaceholder title="Free Courses" /> },
];

export const publicRoutes: AppRoute[] = [
  { path: '/programs', label: 'Programs', title: 'Programs', element: <RoutePlaceholder title="Programs" /> },
  ...programRoutes,
  { path: '/admissions', label: 'Admissions', title: 'Admissions', element: <RoutePlaceholder title="Admissions" /> },
  { path: '/certificate', label: 'Certificate', title: 'Certificate', element: <RoutePlaceholder title="Certificate" /> },
  { path: '/login', label: 'Login', title: 'Login', element: <RoutePlaceholder title="Login" /> },
  { path: '/privacy', label: 'Privacy', title: 'Privacy', element: <RoutePlaceholder title="Privacy" /> },
];

// Domain agents add authenticated destinations after the auth and access contracts exist.
// Keeping this registry separate prevents public routes from implying authenticated access.
export const authenticatedRoutes: AppRoute[] = [];
