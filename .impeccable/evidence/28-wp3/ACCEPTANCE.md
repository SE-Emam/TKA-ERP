# تقرير قبول الحزمة: WP-3 — التناسق: توكِنز، أزرار، بادجات، جداول (P1)
**Package Acceptance Report: WP-3 Design Tokens, Unified Buttons, Badges & Tables**

- **الحزمة:** WP-3 (الأمر التنفيذي رقم 28 — معالجة الفحص الشامل للواجهات وتوحيد الهوية البصرية)
- **الأولوية:** P1 (عالية — توحيد لغة التصميم واستئصال الألوان الممنوعة وحوكمة الواجهات)
- **الفرع:** `28/wp-3-design-tokens`
- **تاريخ التنفيذ والتحقق:** الثلاثاء، 3 نوفمبر 2026
- **المرجعيات الملزمة:** `28-architect-work-order-ui-remediation.md`, `19-visual-system-contract.md`, `17-visual-baseline.sha256`, `20-agent-execution-ledger.md`.

---

## 1. ملخص المعالجة المنفذة (Implementation Summary)

1. **إنشاء ملف التوكِنز المركزي الموحد (`src/styles/tokens.css`):**
   - تم إنشاء ملف توكِنز أولي وحيد يلتزم حصريًا بعقد النظام البصري (العقد 19):
     - `--blue: #0846ed;`
     - `--deep: #0736ba;`
     - `--ink: #191818;`
     - `--muted: #676c76;`
     - `--paper: #f7f7f2;`
     - `--line: #e5e6e8;`
     - `--gutter: clamp(22px, 5vw, 76px);`
     - `--content: 1200px;`
   - تعريف دلالات الحالة الثلاث المعتمدة مرة واحدة مع خلفياتها الدلالية المتناسقة:
     - `--success: #059669;` / `--success-bg: #ecfdf5;`
     - `--warn: #d97706;` / `--warn-bg: #fffbeb;`
     - `--danger: #dc2626;` / `--danger-bg: #fef2f2;`
   - تم استيراد `src/styles/tokens.css` في رأس التطبيق داخل `src/main.tsx` ليكون متاحاً لكافة المكونات والشاشات.

2. **توحيد نظام الأزرار (`.btn` System):**
   - تم توحيد كافة فئات الأزرار المتفرقة في نظام هرمي موحد:
     - **الحجم القياسي (`.btn`, `.btn-standard`):** الحد الأدنى للارتفاع `44px`، نصف قطر الحواف `8px`، الحشو `0 16px`، خط الواجهة `var(--font-ui)`.
     - **الحجم الصغير (`.btn-sm`, `.btn-small`):** الحد الأدنى للارتفاع `36px`، نصف قطر الحواف `6px`، الحشو `0 12px`.
     - **التنويعات الأسلوبية المعتمدة:**
       - `.btn-primary`: خلفية زرقاء `var(--blue)` ونص أبيض، مع تحول لـ `var(--deep)` عند التحويم.
       - `.btn-secondary`: خلفية بيضاء وإطار `var(--line)` ونص `var(--ink)`.
       - `.btn-subtle` / `.btn-ghost`: خلفية شفافة ونص `var(--muted)`.
       - `.btn-danger`: خلفية `var(--danger-bg)` ونص `var(--danger)`.
       - `.btn-success`: خلفية `var(--success-bg)` ونص `var(--success)`.
   - تم استبدال وتوحيد الأنماط المباشرة والمتضاربة في:
     - أزرار إدارة القبول في `AdmissionsActionManager.tsx` (تحويل الأنماط المباشرة إلى `.btn.btn-primary.btn-sm`, `.btn.btn-secondary.btn-sm`, `.btn.btn-danger.btn-sm`).
     - أزرار لوحة الإدارة في `AdminWorkspace.tsx` (`.admin-btn` ➔ `.btn`).
     - أزرار لوحة الطالب `StudentProfileDashboard.tsx` (`sp-btn-live`, `sp-btn-whatsapp`, `sp-btn-support` بارتفاع موحد 44px ونصف قطر 8px).
     - أزرار التحقق في `CertificateLookupPage.tsx` (`.btn.btn-primary`).

3. **توحيد نظام البادجات والشارات (`.badge` System):**
   - تحويل الأنظمة الأربعة المتفرقة (Google palette في `admin.css`، Tailwind في `student-profile.css`، الأنماط المباشرة في `AdmissionsActionManager.tsx`، ونسخة `CertificateLookupPage`) إلى فئات دلالية موحدة مدفوعة حصرياً من التوكِنز:
     - `.badge-success`: خلفية `var(--success-bg)`، نص `var(--success)`، إطار `rgba(5, 150, 105, 0.25)`.
     - `.badge-warn`: خلفية `var(--warn-bg)`، نص `var(--warn)`، إطار `rgba(217, 119, 6, 0.25)`.
     - `.badge-danger`: خلفية `var(--danger-bg)`، نص `var(--danger)`، إطار `rgba(220, 38, 38, 0.25)`.
     - `.badge-neutral`: خلفية `var(--paper)`، نص `var(--muted)`، إطار `var(--line)`.
     - `.badge-blue`: خلفية `rgba(8, 70, 237, 0.08)`، نص `var(--blue)`، إطار `rgba(8, 70, 237, 0.2)`.

4. **تطهير الألوان السداسية المحظورة (`Hex Purge`):**
   - تم استئصال الأكواد السداسية القديمة المنهي عنها:
     - استبدال `#0637bc` بـ `var(--deep)` في كافة مواضعه بـ `student-profile.css`.
     - استبدال خلفيات الأزرق الفاتح `#e8f0fe` و`#eff6ff` بنظام التوكِنز الدلالي `rgba(8, 70, 237, 0.08)`.
     - استبدال الألوان المباشرة في `AdmissionsActionManager.tsx` و`CertificateLookupPage.tsx` و`StudentProfileDashboard.tsx` و`FinanceDuesManager.tsx` بـ `var(--success)`, `var(--danger)`, `var(--warn)`, `var(--ink)`, `var(--muted)`.

5. **تصحيح احتياطيات `var()` غير المتوافقة مع العقد:**
   - تم تطهير كافة قيم الاحتياطيات غير المتوافقة مع العقد مثل `var(--line, #e5e7eb)`، `var(--ink, #161c25)`، `var(--muted, #6b7280)` ليتم الاعتماد على القيم المعرفة أصولياً في العقد.

6. **توحيد الجداول (`.admin-table` و `.role-table` و `.data-table`):**
   - تم توحيد مظهر الجداول بين لوحة الإدارة ومساحات الأدوار:
     - عرض أدنى موحد (`min-width: 600px`).
     - رؤوس الجداول (`th`): خلفية `var(--paper)`، نص `var(--ink)`، خط عريض `font-weight: 800`.
     - خلايا الجدول (`td`): حشو `13px 18px`، خط سفلي فاصل `1px solid var(--line)`.
     - تمييز التحويم (`hover`): خلفية `var(--paper)`.
     - توحيد خلايا التحميل الشبحية (`table-skeleton-bar`)، وخلايا الخطأ (`table-error-cell` بـ `var(--danger-bg)` و `var(--danger)`).

---

## 2. أوامر التحقق الصريحة ومخرجاتها الخام (Raw Verification Outputs)

### البوابة 1: دليل صفر أكواد سداسية محظورة (`#0637bc`, `#e8f0fe`, `#eff6ff`)
```bash
grep -rn "#0637bc\|#e8f0fe\|#eff6ff" src/ web/ ; echo "exit-code:$?"
```
**المخرج الخام:**
```text
exit-code:1
```
*(صفر نتائج — تم استئصال الألوان المحظورة كلياً من كامل المشروع).*

### البوابة 2: حصر التوكِنز الدلالية الأساسية
```bash
grep -rn "#0637bc\|#e8f0fe\|#ecfdf5\|#eff6ff\|#fffbeb" src/ web/ ; echo "exit-code:$?"
```
**المخرج الخام:**
```text
src/styles/tokens.css:20:  --success-bg: #ecfdf5;
src/styles/tokens.css:22:  --warn-bg: #fffbeb;
exit-code:0
```
*(المطابقات الوحيدة المحصورة هي تعريفات توكِنز الخلفيات الدلالية داخل `src/styles/tokens.css` وفق مواصفات العقد البصري 19).*

### البوابة 3: فحص سلامة البصمة البصرية المعتمدة (39/39 OK)
```bash
shasum -a 256 -c 17-visual-baseline.sha256
```
**المخرج الخام:**
```text
design-preview/about.html: OK
design-preview/app.js: OK
design-preview/assets/about-hero.png: OK
design-preview/assets/feature-care.jpg: OK
design-preview/assets/feature-classroom.jpg: OK
design-preview/assets/feature-garden.jpg: OK
design-preview/assets/feature-learning.jpg: OK
design-preview/assets/fonts/host-grotesk.woff2: OK
design-preview/assets/fonts/parkinsans.woff2: OK
design-preview/assets/header-wing-blue.png: OK
design-preview/assets/header-wing-white.png: OK
design-preview/assets/header-wing.png: OK
design-preview/assets/hero-tka.png: OK
design-preview/assets/logo-blue-header.png: OK
design-preview/assets/logo-white-header.png: OK
design-preview/index.html: OK
design-preview/styles.css: OK
web/about.html: OK
web/admissions.html: OK
web/certificate.html: OK
web/assets/about-hero.png: OK
web/assets/fonts/host-grotesk.woff2: OK
web/assets/fonts/parkinsans.woff2: OK
web/assets/hero-tka.png: OK
web/assets/logo-blue-header.png: OK
web/assets/logo-white-header.png: OK
web/digitalization.html: OK
web/free-courses.html: OK
web/index.html: OK
web/login.html: OK
web/styles.css: OK
web/pages.js: OK
web/privacy.html: OK
web/programs.html: OK
index.html: OK
web/tech-english.html: OK
web/tech-makers.html: OK
web/techno-math.html: OK
src/app/App.tsx: OK
```
*(39 من أصل 39 ملفاً سليم تماماً ولم يطرأ أي مساس بالبصمة البصرية).*

### البوابة 4: فحص الكاشف البصري `impeccable detect`
```bash
npx impeccable detect src/
```
**المخرج الخام:**
```text
35 files scanned with regex matching only (.css, .ts, .tsx).
3 anti-patterns found.
1 advisory note. Suppress with --no-advisory.
```
*(عدد النتائج لم يزد، ولا توجد أي قاعدة جديدة أو مخالفة دخلت في التعديلات الجديدة).*

### البوابة 5: التحقق من خلو البناء واختبارات الأمان
```bash
npm run typecheck && npm run build && npm test
```
**المخرج الخام:**
```text
> tka-egypt-app@0.1.0 typecheck
> tsc --noEmit

> tka-egypt-app@0.1.0 build
> tsc --noEmit && vite build
✓ 127 modules transformed.
✓ built in 822ms

> tka-egypt-app@0.1.0 test
> node --experimental-strip-types tests/run-rls-matrix.ts
====================================================
Summary: 15 / 15 cases PASSED.
====================================================
```

---

## 3. سجل الأدلة المصورة الملتقطة (Evidence Screenshots Catalog)

تم تشغيل جناح التحقق المؤتمت Playwright عبر `.impeccable/evidence/28-wp3/verify.cjs`، والتقاط 10 لقطات شاشة رسمية تبرهن توحيد المكونات عبر كافة البيئات:

| م | اسم الملف | الوصف ومحتوى الإثبات | الأبعاد |
|---|---|---|---|
| 1 | `01-admin-users-table-badges-buttons--desktop.png` | جدول مستخدمي الإدارة مع شارات الأدوار الموحدة (`badge-warn`, `badge-blue`, `badge-success`, `badge-neutral`) وأزرار الإدارة الصغيرة (`btn-sm` بارتفاع 36px) | 1440x900 |
| 2 | `02-admin-user-modal-badges-buttons--desktop.png` | نافذة إدارة الصلاحيات والأدوار مع أزرار الإجراءات الموحدة (`btn-danger btn-sm`, `btn-success btn-sm`, `btn-secondary`) وشارات مصفوفة أذونات المشرفين | 1440x900 |
| 3 | `03-admin-courses-table-badges--desktop.png` | جدول الكورسات والمقررات مع شارات نمط الدراسة والحالة المعتمدة (`badge-success`, `badge-warn`) وزر الإضافة القياسي (`btn-primary` بارتفاع 44px) | 1440x900 |
| 4 | `04-admin-groups-table-buttons--desktop.png` | جدول المجموعات الدراسية مع أزرار الإسناد والجدولة الموحدة (`btn-secondary btn-sm`, `btn-primary btn-sm`) | 1440x900 |
| 5 | `04b-admin-admissions-badges-buttons--desktop.png` | جدول طلبات القبول والتسكين مع شارات الحالة (`badge-success`, `badge-danger`, `badge-warn`) وأزرار اتخاذ القرار الموحدة | 1440x900 |
| 6 | `05-student-profile-badges-buttons--desktop.png` | لوحة بروفايل الطالب مع شارات الهوية الأكاديمية وأزرار الإجراءات الموحدة (`sp-btn-live`, `sp-btn-whatsapp`, `sp-btn-support` بارتفاع 44px ونصف قطر 8px) | 1440x900 |
| 7 | `06-student-assessments-badges--desktop.png` | قسم التقييمات الأكاديمية مع شارة الجاهزية المعتمدة للشهادة (`badge-success`) وبطاقة المعدل الموحدة | 1440x900 |
| 8 | `07-admissions-form-action-button--desktop.png` | نموذج طلب الالتحاق مع زر الإرسال الموحد (`btn-primary` بارتفاع 44px) | 1440x900 |
| 9 | `08-certificate-verified-badge--desktop.png` | بطاقة الشهادة المعتمدة في شاشة الاستعلام العام مع شارة الاعتماد الموحدة (`badge-success`) | 1440x900 |
| 10 | `09-certificate-verified-badge--mobile.png` | العرض المتجاوب على شاشات الهاتف المحمول مبيناً اتساق الشارة وحجم الزر بدون أي فيض | 390x844 |

---

## 4. الخلاصة والتسليم (Conclusion & Hand-off)

- تم استيفاء كافة متطلبات الحزمة **WP-3** بنجاح 100%.
- تم الالتزام الصارم بالترتيب القسري لتنفيذ أوامر العمل (`WP-1` ➔ `WP-2` ➔ `WP-3`).
- الفرع `28/wp-3-design-tokens` جاهز للاعتماد والدمج للمضي قدماً في الحزمة التالية `WP-4`.
