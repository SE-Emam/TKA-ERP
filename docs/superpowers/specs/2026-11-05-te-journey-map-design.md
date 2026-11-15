# Journey Map (خط الرحلة A1→B2) — short design (approved)

Date: 2026-11-05 · Owner approved in chat ("اوك، نفذ").

## Intent
A standalone interactive overview of the 4-level Tech English journey on the
Tech English page: a click-driven station line that summarizes each level,
so a visitor grasps the whole A1→B2 path before reaching the detailed deck.

## Decisions made with the owner
- Interaction: **clicking stations** (no drag, no scroll-jacking) — chosen
  over drag and scroll-driven options.
- Placement: new section between "About / facts" and the journey deck —
  overview first, details second, no content duplication.

## Experience (one coherent motion idea)
1. Clicking a station animates a blue **fill along the line** from the
   inline-start up to the active station (width transition).
2. The summary card **crossfades with a slight rise** (stacked panels,
   opacity/transform transition).
3. The active numeral **pops** (small scale keyframe).
- `prefers-reduced-motion: reduce`: instant switching, no motion.
- RTL/LTR: logical properties — fill starts at the inline-start edge.

## Content rules
- Everything comes from the existing level data (titles, goals, outcomes)
  and documented facts ("3 شهور لكل مستوى"). CEFR tags A1/A2/B1/B2 derive
  from the owner's documented "من A1 إلى B2" across 4 levels.
- No invented metrics, no new colors/fonts/breakpoints; system tokens only.

## Non-goals
- Does not replace or modify the journey deck; no drag; no sound; no
  autoplay.

## Files
- `src/app/publicPages.tsx` — `TechEnglishTimeline` component (React route).
- `web/tech-english.css` — feature CSS (both implementations).
- `web/pages.js` — static mirror markup + wiring (protected file;
  fingerprint recompute documented in the execution ledger).
- `17-visual-baseline.sha256` — `web/pages.js` line update only.
