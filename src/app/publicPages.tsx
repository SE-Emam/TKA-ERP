import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import heroTka from '../../web/assets/hero-tka.png';
import aboutHero from '../../web/assets/about-hero.png';

export const programs = [
  { id: 'tech-makers', title: 'Tech Makers', summary: 'Explore technology through guided practice, creative problem-solving, and projects.', mark: 'TM' },
  { id: 'techno-math', title: 'Techno Math', summary: 'Discover mathematical ideas through a practical, technology-connected learning path.', mark: 'TM' },
  { id: 'tech-english', title: 'Tech English', summary: 'Build English communication skills through a learning path connected to technology.', mark: 'TE' },
  { id: 'digitalization', title: 'Digitalization', summary: 'Explore digital tools and practical skills for a changing world.', mark: 'DX' },
  { id: 'free-courses', title: 'Free Courses', summary: 'Explore free learning opportunities and access course content after registration activation.', mark: 'FC' },
];

interface HeroProps {
  eyebrow?: string;
  title: ReactNode;
  copy?: string;
  image: string;
  action?: { href: string; label: string };
  className?: string;
}

function Hero({ eyebrow, title, copy, image, action, className = '' }: HeroProps) {
  return <section className={`hero ${className}`} style={{ backgroundImage: `url("${image}")` }}>
    <div className="hero-shade" />
    <div className="hero-content wrap">
      {eyebrow ? <p className="eyebrow"><span />{eyebrow}</p> : null}
      <h1>{title}</h1>
      {copy ? <p className="hero-copy">{copy}</p> : null}
      {action ? <div className="hero-actions"><Link className="button button-light" to={action.href}>{action.label}<span aria-hidden="true">→</span></Link></div> : null}
    </div>
  </section>;
}

export function HomePage() {
  return <section className="section wrap"><h1>We combine learning and technology</h1><p>Explore learning pathways made for curious minds—combining technology, creativity, and hands-on practice.</p><Link className="inline-link" to="/programs">Explore our programs</Link></section>;
}
