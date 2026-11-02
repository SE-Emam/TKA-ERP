# 23 — Platform Shell Review

Status: initial scaffold only; not accepted as a complete public UI.

## Findings

| ID | Priority | Evidence | Required correction |
|---|---|---|---|
| PLAT-01 | Resolved in source; runtime test pending | `src/app/App.tsx` now renders `.menu-toggle`, binds `aria-expanded`/`aria-controls`, toggles `.primary-nav.open`, closes on navigation, and closes the dropdown on Escape/focus exit. | Test keyboard and mobile viewport once Node/build/browser preview are available. Existing `web/styles.css` remains unchanged. |
| PLAT-02 | Resolved in source; route test pending | `src/app/routeRegistry.tsx` now includes all five program slugs, Free Courses and Privacy; `src/app/App.tsx` reproduces the Programs dropdown with existing selectors. | Compare all URLs/content against the prototype after build; no old HTML was changed. |
| PLAT-03 | Provisional only | Root `index.html` now uses `lang="en" dir="ltr"`, matching current `web/index.html:2`; `06:22` still classifies Arabic RTL as a product assumption. | Do not treat the current language as a final owner-approved decision; implement localization only after explicit approval. |
| PLAT-04 | Resolved in source; visual comparison pending | `src/app/App.tsx` now uses `.footer-main`, `.footer-brand`, `.footer-links`, `.footer-utility`, `.footer-bottom` matching structure in `web/pages.js:114-116`. | Compare rendering against the prototype after build; no existing footer or CSS was modified. |
| PLAT-05 | P1 | No lockfile; Node/npm unavailable. `npm run typecheck` and `npm run build` both exit 127. | Provide approved Node/npm, generate lockfile, install dependencies and rerun checks. |
| PLAT-06 | Verification after build | `BrowserRouter` is present. Cloudflare Pages currently treats a project without a top-level `404.html` as an SPA and serves the root for unmatched paths; see [Cloudflare Pages — Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/). | No `_redirects` file is required for the default Pages SPA behavior. After a real build, verify direct deep links against the configured output and re-check if Pages Functions are added. |

## Verified

- Protected visual baseline passed all 37 files before and after scaffold (`exit 0`), as reported by Agent 03.
- `package.json` and `tsconfig.json` passed Python JSON parsing (`exit 0`).
- `src/main.tsx` imports `../web/styles.css` directly; no duplicate CSS system was added.
- Authenticated route registry is intentionally empty pending approved auth/access contracts.

## Acceptance state

**RESULT:** scaffold foundation only.  
**CHANGES:** this review report only.  
**VALIDATION:** static review of `App.tsx`, `routeRegistry.tsx`, `StatusPanel.tsx`, `index.html`, `package.json`, `tsconfig.json`, and original `web` CSS/JS.  
**BLOCKERS:** lockfile, build/typecheck, browser interaction checks, and product approval of launch locale. PLAT-01/02/04 are implemented in source but not runtime-verified. Deep-link fallback is a deployment verification item, not a confirmed code blocker.
