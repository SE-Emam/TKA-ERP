# Repository Cleanup and Publish Preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** تنظيف المستودع تنظيفًا حازمًا وتجهيزه لـ GitHub وCloudflare Pages مع الحفاظ على كود التطبيق وmigrations واختبارات التشغيل، دون تنفيذ نشر فعلي أو حذف ملفات لازمة للإنتاج.

**Architecture:** يبدأ العمل بجرد مرجعي يمنع حذف الملفات المستخدمة، ثم حذف نهائي للملفات المؤقتة والمواد غير المرتبطة، ثم تجهيز Cloudflare Pages وCI، ثم تحديث التوثيق وسجل التنفيذ، وأخيرًا تشغيل بوابات البناء والاختبارات وفحص الأصول والبصمة البصرية.

**Tech Stack:** Vite، React، TypeScript، Supabase migrations، GitHub Actions، Cloudflare Pages، Node/Playwright، shell وPython verification scripts.

**Spec:** `docs/superpowers/specs/2026-12-01-repository-cleanup-and-publish-prep-design.md`

## Global Constraints

- لا تُعدّل `design-preview/` أو `web/` أو الأصول المحمية إلا إذا ثبت أنها غير مستخدمة، ولا تُحدّث `17-visual-baseline.sha256`.
- لا تُحذف migrations أو سياسات RLS أو اختبارات قاعدة البيانات المطلوبة.
- لا تُوضع مفاتيح Supabase الإدارية أو أي أسرار إنتاجية في GitHub أو Cloudflare أو الملفات المتتبعة.
- لا يُنفّذ نشر فعلي أو push أو إنشاء مشروع Supabase مستضاف دون طلب منفصل.
- لا يُعتبر `127.0.0.1` عنوانًا صالحًا داخل حزمة Production.
- أي ملف يُحذف يجب أن يكون غير مستخدم أو مؤقتًا أو تاريخيًا غير مطلوب، مع تسجيل مساره وسبب حذفه.
- يجب الحفاظ على تغييرات المستخدم الموجودة وعدم الكتابة فوقها.

## Review Focus

- **ملف مستخدم أو أصل مستخدم يُحذف بالخطأ:** يجب أن يمر فحص المراجع قبل الحذف، وتفشل العملية إذا بقيت إشارة إلى مسار محذوف.
- **إعداد استضافة متعارض:** يجب أن يطابق fallback وheaders مضيف Cloudflare Pages دون ترك إعداد Vercel فعالًا بلا قرار.
- **تسريب عنوان محلي أو سر في build:** يجب أن يكون فحص `dist` وsecret scan خاليًا من `127.0.0.1` والمفاتيح.
- **كسر migrations أو اختبارات المشروع:** يجب أن تنجح typecheck/build/unit/contrast واختبارات قاعدة البيانات المتاحة.
- **تغيير بصري غير مصرح:** يجب أن تبقى `17-visual-baseline.sha256` مطابقة.

---

### Task 1: Inventory and deletion manifest

**Files:**
- Create: `docs/superpowers/evidence/2026-12-01-cleanup-manifest.md`
- Modify: `20-agent-execution-ledger.md`
- Inspect: repository files, imports, public asset references, docs links, symlinks

**Interfaces:**
- Produces a reviewed deletion manifest containing exact paths, category, reason, and reference scan result.
- Later tasks may delete only paths listed as safe in this manifest.

- [ ] **Step 1: Build a complete candidate inventory**

Run file, symlink, image, temporary-file, and tracked-file listings; separately list all files under `src`, `public`, `supabase`, `tests`, `scripts`, `.github`, `docs`, `web`, and `design-preview`.

- [ ] **Step 2: Scan references before deletion**

Search imports, URL paths, Markdown links, CSS `url()`, Vite public paths, migration references, test references, and package scripts for every candidate asset/document.

- [ ] **Step 3: Classify candidates**

Classify each candidate as `keep-runtime`, `keep-verification`, `keep-contract`, `delete-temporary`, `delete-unused-asset`, `delete-historical-doc`, or `blocked-uncertain`. Uncertain files remain untouched.

- [ ] **Step 4: Write the manifest and ledger entry**

Record only exact paths approved by the classification rules. Include a count of candidates in each category and explicitly list protected directories that were not deleted.

- [ ] **Step 5: Verify the manifest is internally consistent**

Run a script or shell check that every deletion candidate exists and every protected path is absent from the deletion list. Expected result: no conflicts.

---

### Task 2: Execute hard cleanup

**Files:**
- Delete: only paths marked `delete-temporary`, `delete-unused-asset`, or `delete-historical-doc` in Task 1
- Modify: `20-agent-execution-ledger.md`
- Test: reference scan output from Task 1

**Interfaces:**
- Consumes the approved deletion manifest.
- Produces a repository with no references to deleted paths and no known temporary review artifacts.

- [ ] **Step 1: Delete only manifest-approved paths**

Use versioned-file deletion for tracked files and ordinary removal for untracked temporary files. Do not use broad wildcard deletion against protected directories.

- [ ] **Step 2: Re-run reference and symlink checks**

Search the repository for deleted basenames and resolve all symlinks. Expected result: no references to deleted files and no broken symlinks.

- [ ] **Step 3: Check assets against the build graph**

Run the production build and inspect emitted assets. Expected result: all required assets resolve and no deleted asset is requested by the build.

- [ ] **Step 4: Record actual deletion evidence**

Update the ledger with exact deleted paths, command results, and any candidates deliberately retained because their usage was uncertain.

---

### Task 3: Prepare Cloudflare Pages configuration

**Files:**
- Create or modify: `public/_headers`
- Create or modify: `public/_redirects`
- Modify: `README.md`
- Inspect/remove: legacy host configuration only if the reference scan proves it is unused

**Interfaces:**
- `public/_headers` provides security headers for the deployed static site.
- `public/_redirects` provides SPA fallback without changing application routes.

- [ ] **Step 1: Add Cloudflare security headers**

Add headers for `Content-Security-Policy` compatible with the current Supabase and asset usage, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and frame protection. Do not invent external origins; derive allowed origins from actual code dependencies.

- [ ] **Step 2: Add the SPA fallback**

Configure `/ /index.html 200` or the repository’s equivalent Cloudflare Pages fallback, while preserving static files and avoiding a redirect loop.

- [ ] **Step 3: Verify generated output receives the files**

Run the build and confirm `_headers` and `_redirects` are copied to `dist/` if required by the project’s Vite setup.

- [ ] **Step 4: Document deployment variables and commands**

Update `README.md` with build command, output directory, required public variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL`, and configured WhatsApp value if retained), and an explicit statement that service-role keys never belong in Pages variables.

- [ ] **Step 5: Verify no production host conflict remains**

Check for Vercel, Wrangler, and Cloudflare configuration. Keep only the selected Cloudflare Pages path unless a file is required by the existing application build.

---

### Task 4: Strengthen GitHub CI for publish readiness

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `package.json` only if a missing non-secret verification script is required
- Modify: `README.md` for CI status and local commands

**Interfaces:**
- CI must run without production secrets on pull requests and pushes to `main`.
- Existing commands remain authoritative: `npm run typecheck`, `npm run verify:build`, `npm run test:unit`, and `npm run test:contrast`.

- [ ] **Step 1: Add deterministic dependency installation and test gates**

Keep `npm ci`, then run typecheck, build verification, unit tests, and contrast audit in separate named steps so failures are diagnosable.

- [ ] **Step 2: Add repository hygiene checks**

Add checks for tracked `.env` files, obvious secret patterns, broken symlinks, and forbidden `127.0.0.1` references in generated production output.

- [ ] **Step 3: Keep environment-dependent checks explicit**

Do not make CI depend on a local Supabase daemon or production project. If an RLS/database job cannot run in the current workflow, document it rather than reporting a false pass.

- [ ] **Step 4: Validate the workflow syntax and local equivalents**

Run the same commands locally and inspect the workflow diff. Expected result: no shell syntax errors and all non-environment-dependent checks pass.

---

### Task 5: Update current documentation and execution ledger

**Files:**
- Modify: `README.md`
- Modify: `35-publish-readiness-review.md` or replace with a concise current readiness record
- Modify: `20-agent-execution-ledger.md`
- Modify: `14-handoff-checklist.md` only where stale claims directly conflict with current verified evidence

**Interfaces:**
- Documentation must distinguish local readiness, Preview readiness, and production readiness.
- Historical evidence that remains necessary must be labeled historical rather than silently rewritten.

- [ ] **Step 1: Remove stale claims from README**

Replace statements claiming Node/npm are unavailable, build is unverified, or all backend behavior is only a prototype when current evidence proves otherwise. Preserve explicit production limitations.

- [ ] **Step 2: Record the cleanup and publish boundary**

Document that no Supabase hosted project, GitHub remote, or Cloudflare production deployment was created by this task unless independently verified.

- [ ] **Step 3: Update the ledger with evidence, not intentions**

Record exact commands and outcomes for deletion, configuration, and verification. Do not mark future deployment steps as complete.

- [ ] **Step 4: Check documentation links**

Run a Markdown/path reference scan and correct only links broken by this cleanup.

---

### Task 6: Final verification and handoff

**Files:**
- Modify: `20-agent-execution-ledger.md` with final results only
- Delete: any remaining approved temporary files discovered during verification

- [ ] **Step 1: Run code and build checks**

Run:

```bash
npm run typecheck
npm run verify:build
npm run test:unit
npm run test:contrast
git diff --check
```

Expected: all commands pass.

- [ ] **Step 2: Run database checks available in Docker**

Run the project’s documented local database/RLS verification commands. Expected: pass when Docker/Supabase is available; otherwise record the exact environmental blocker without claiming success.

- [ ] **Step 3: Verify production bundle safety**

Run:

```bash
grep -R "127.0.0.1" dist/ || true
```

Expected: no output after production environment variables are supplied. Scan tracked files for secrets and verify `.env.local` is untracked/ignored.

- [ ] **Step 4: Verify visual baseline**

Run `shasum -c 17-visual-baseline.sha256`. Expected: all protected files pass.

- [ ] **Step 5: Review final diff and status**

Inspect `git diff --stat`, `git diff --name-status`, and `git status --short`; verify no user changes were overwritten and no unexpected generated files remain.

- [ ] **Step 6: Write handoff summary**

Summarize deleted files/categories, files added/modified, tests passed, remaining production blockers, and the exact next manual steps for Supabase, GitHub, and Cloudflare Pages.
