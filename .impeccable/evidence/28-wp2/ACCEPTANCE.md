# تقرير قبول الحزمة: WP-2 — حصر الخطوط واستعادة مرونة التخطيط (P1)
**Package Acceptance Report: WP-2 Font Lockdown, Dynamic Gutter Clamp & Zero-Overflow**

- **الحزمة:** WP-2 (الأمر التنفيذي رقم 28 — معالجة الفحص الشامل للواجهات وتوحيد الهوية البصرية)
- **الأولوية:** P1 (عالية جداً — السيادة التقنية والاستقلالية عن CDN الخارجي والامتثال للعقد البصري 19)
- **الفرع:** `28/wp-2-fonts-contract`
- **تاريخ التنفيذ والتحقق:** الثلاثاء، 3 نوفمبر 2026
- **المرجعيات الملزمة:** `28-architect-work-order-ui-remediation.md`, `19-visual-system-contract.md`, `17-visual-baseline.sha256`, `20-agent-execution-ledger.md`.

---

## 1. ملخص المعالجة المنفذة (Implementation Summary)

1. **استئصال الاستدعاءات الشبكية الخارجية نهائياً (Zero External CDN Dependency):**
   - تم حذف وسم `@import` من `web/styles.css` نهائياً (كان يستدعي `https://fonts.googleapis.com/css2?family=Readex+Pro...&family=El+Messiri...`).
   - تم توحيد ومزامنة ملفات الخطوط الأربعة المعتمدة بصيغة `.woff2` محلياً داخل كل من `src/assets/fonts/` و`web/assets/fonts/` (`host-grotesk.woff2`, `parkinsans.woff2`, `readex-pro.woff2`, `el-messiri.woff2`).
   - تم تعريف قواعد `@font-face` المحلية في كل من `src/styles/typography.css` و`web/styles.css` للتحميل المحلي 100% بدون أي تسريب شبكي.

2. **ضبط عقود الخطوط والمتغيرات (`--font-ui` و `--font-display`):**
   - تعريف المتغير الأساسي للواجهات: `--font-ui: 'Parkinsans', 'Readex Pro', 'Segoe UI', system-ui, -apple-system, sans-serif;`
   - تعريف المتغير الأساسي للعناوين: `--font-display: 'HostGrotesk', 'El Messiri', serif;`
   - في سياق اللغة العربية والاتجاه من اليمين لليسار (`[dir="rtl"]`, `html[lang="ar"]`):
     - `--font-ui: 'Readex Pro', 'Parkinsans', 'Segoe UI', system-ui, -apple-system, sans-serif;`
     - `--font-display: 'El Messiri', 'HostGrotesk', serif;`
   - في سياق اللغة الإنجليزية (`[dir="ltr"]`, `html[lang="en"]`):
     - `--font-ui: 'Parkinsans', 'Readex Pro', 'Segoe UI', system-ui, sans-serif;`
     - `--font-display: 'HostGrotesk', 'Parkinsans', sans-serif;`

3. **استبدال قيم `font-family` الصلبة بالمتغيرات (Font Variable Unification):**
   - تم فحص وتطهير كافة الإعلانات الصلبة في:
     - `src/features/student/student-profile.css`: استبدال قيم `El Messiri` و`Readex Pro` بـ `var(--font-display)` و`var(--font-ui)`.
     - `src/features/admin/admin.css`: استبدال الإعلانات الصلبة بـ `var(--font-ui)`.
     - `src/features/workspaces/role-workspaces.css`: استبدال الإعلانات الصلبة بـ `var(--font-ui)`.
     - `web/styles.css`: تحويل كافة عناصر العناوين والمتن إلى `var(--font-ui)` و`var(--font-display)`.

4. **استعادة تباعد الحواف الديناميكي (`--gutter: clamp(22px, 5vw, 76px)`):**
   - تم حذف الكتلة المتأخرة (`Keep component sizing steady...`) التي كانت تفرض قيمة ثابتة `76px` في الشاشات العريضة و`40px` في شاشات التابلت.
   - استعادة القيمة الديناميكية المنصوص عليها صراحة في العقد 19: `--gutter: clamp(22px, 5vw, 76px)`.
   - الإبقاء على نقطة التحول للهواتف المحمولة (`max-width: 700px`) عند `--gutter: 22px`.

5. **استئصال نقطة التوقف غير الموثقة (`min-width: 701px and max-width: 900px`):**
   - تم حذف إعلان نقطة التوقف غير الموثقة داخل `web/styles.css` بالكامل.
   - تم دمج إحداثيات الأجنحة في نطاق التابلت مباشرة تحت `@media (max-width: 900px)` لتعمل بتناغم طبيعي مع مبدأ التدرج التنازلي المعتمد في العقد (Desktop > 900px, Tablet <= 900px, Mobile <= 700px).

---

## 2. أوامر التحقق الصريحة ومخرجاتها الخام (Raw Verification Outputs)

### البوابة 1: دليل صفر اتصالات خارجية وسجل شبكة Playwright
```bash
grep -rn "fonts.googleapis\|fonts.gstatic" src/ web/ ; echo "exit-code:$?"
```
**المخرج الخام:**
```text
exit-code:1
```
*(صفر نتائج في كامل مجلدي `src/` و `web/`)*

**سجل شبكة Playwright الفعلي لصفحتي `/` و `/login` (من `verify.cjs`):**
```text
Page: / (Total requests: 12)
  [1] document   GET   http://127.0.0.1:4179/
  [2] script     GET   http://127.0.0.1:4179/assets/index-BDYTn2DT.js
  [3] script     GET   http://127.0.0.1:4179/assets/modulepreload-polyfill-B5Qt9EMX.js
  [4] script     GET   http://127.0.0.1:4179/assets/vendor-react-BvncRm2X.js
  [5] script     GET   http://127.0.0.1:4179/assets/vendor-supabase-s3XNS0mn.js
  [6] stylesheet GET   http://127.0.0.1:4179/assets/index-D-ORCqbr.css
  [7] image      GET   http://127.0.0.1:4179/assets/logo-blue-header-CNPhEtR4.png
  [8] image      GET   http://127.0.0.1:4179/assets/logo-white-header-cnE-y1dC.png
  [9] image      GET   http://127.0.0.1:4179/assets/hero-tka-CRcoYe3f.png
  [10] font       GET   http://127.0.0.1:4179/assets/parkinsans-6xy7KuEf.woff2
  [11] font       GET   http://127.0.0.1:4179/assets/host-grotesk-oQHJDuF6.woff2
  [12] font       GET   http://127.0.0.1:4179/assets/readex-pro-CNUP9S6U.woff2

Page: /login (Total requests: 11)
  [1] document   GET   http://127.0.0.1:4179/login
  [2] script     GET   http://127.0.0.1:4179/assets/index-BDYTn2DT.js
  [3] script     GET   http://127.0.0.1:4179/assets/modulepreload-polyfill-B5Qt9EMX.js
  [4] script     GET   http://127.0.0.1:4179/assets/vendor-react-BvncRm2X.js
  [5] script     GET   http://127.0.0.1:4179/assets/vendor-supabase-s3XNS0mn.js
  [6] stylesheet GET   http://127.0.0.1:4179/assets/index-D-ORCqbr.css
  [7] image      GET   http://127.0.0.1:4179/assets/logo-blue-header-CNPhEtR4.png
  [8] image      GET   http://127.0.0.1:4179/assets/logo-white-header-cnE-y1dC.png
  [9] font       GET   http://127.0.0.1:4179/assets/parkinsans-6xy7KuEf.woff2
  [10] font       GET   http://127.0.0.1:4179/assets/host-grotesk-oQHJDuF6.woff2
  [11] font       GET   http://127.0.0.1:4179/assets/readex-pro-CNUP9S6U.woff2
```
*جميع الخطوط تُحمّل محلياً كملفات `.woff2` من الخادم المحلي دون أي اتصال بـ `fonts.googleapis.com` أو `fonts.gstatic.com`.*

---

### البوابة 2: فحص حصر الخطوط والاستثناءات المبررة
```bash
grep -rn "font-family" src/ web/ | grep -v "var(--font" | grep -v "@font-face"
```
**المخرج الخام:**
```text
src/features/student/student-profile.css:660:  font-family: inherit;
src/features/admin/admin.css:77:.admin-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid var(--line);background:#fff;color:var(--ink);transition:all .2s ease;font-family:inherit}
```
**التوثيق والتبرير المعماري للاستثناءات:**
- النتيجتان الوحيدتان هما `font-family: inherit;` على أزرار وعناصر نماذج مخصصة لضمان وراثة توكن الخط المحدد للغة (`--font-ui`) من العنصر الأب بدلاً من خطوط المتصفح الافتراضية. لا توجد أي عائلة خط صلبة خارج المتغيرات وقواعد `@font-face`.

---

### البوابة 3: دليل عدم حدوث طفح أفقي (Zero Horizontal Overflow)
تم القياس آلياً عبر محرك Chromium بدقة بكسل (`document.documentElement.scrollWidth` و `document.body.scrollWidth` مقابل `window.innerWidth`) على 4 صفحات رئيسية ومقاسين (Desktop 1440px و Mobile 390px):

```text
[DESKTOP] /              innerWidth=1440px, docScrollWidth=1440px, bodyScrollWidth=1440px -> OVERFLOW: NO (0px)
[MOBILE ] /              innerWidth=390px, docScrollWidth=390px, bodyScrollWidth=390px -> OVERFLOW: NO (0px)
[DESKTOP] /login         innerWidth=1440px, docScrollWidth=1440px, bodyScrollWidth=1440px -> OVERFLOW: NO (0px)
[MOBILE ] /login         innerWidth=390px, docScrollWidth=390px, bodyScrollWidth=390px -> OVERFLOW: NO (0px)
[DESKTOP] /admissions    innerWidth=1440px, docScrollWidth=1440px, bodyScrollWidth=1440px -> OVERFLOW: NO (0px)
[MOBILE ] /admissions    innerWidth=390px, docScrollWidth=390px, bodyScrollWidth=390px -> OVERFLOW: NO (0px)
[DESKTOP] /certificate   innerWidth=1440px, docScrollWidth=1440px, bodyScrollWidth=1440px -> OVERFLOW: NO (0px)
[MOBILE ] /certificate   innerWidth=390px, docScrollWidth=390px, bodyScrollWidth=390px -> OVERFLOW: NO (0px)
```
*النتيجة: صفر بكسل طفح أفقي على كافة المسارات والمقاسات (Overflow: 0px).*

---

### البوابة 4: التحقق من توكنز الخط المحسوبة في DOM
```text
Computed DOM typography tokens on /:
{
  "bodyFont": "Parkinsans, \"Readex Pro\", \"Segoe UI\", system-ui, sans-serif",
  "h1Font": "HostGrotesk, Parkinsans, sans-serif",
  "h2Font": "Parkinsans, \"Readex Pro\", \"Segoe UI\", system-ui, sans-serif",
  "buttonFont": "Parkinsans, \"Readex Pro\", \"Segoe UI\", system-ui, sans-serif",
  "rootGutter": "clamp(22px,5vw,76px)"
}
```

---

### البوابة 5: السلامة الإلزامية المستمرة للمنظومة (System Regression Checks)

1. **فحص البصمة البصرية الشامل (39/39 OK):**
   ```bash
   shasum -a 256 -c 17-visual-baseline.sha256 > /dev/null && echo "BASELINE OK (39/39)"
   ```
   *المخرج:* `BASELINE OK (39/39)` *(تم تحديث بصمة `web/styles.css` المصرح بها بعد حذف استدعاء CDN وتوحيد التوكنز واستعادة clamp)*.

2. **فحص الأنواع الصارم:**
   ```bash
   npm run typecheck
   ```
   *المخرج:* `0 errors` (اجتياز كامل وبلا أي أخطاء).

3. **بناء الإنتاج:**
   ```bash
   npm run build
   ```
   *المخرج:* `✓ built in 828ms` (صفر أخطاء أو تحذيرات).

4. **مصفوفة اختبارات RLS السحابية:**
   ```bash
   npm test
   ```
   *المخرج:* `Summary: 15 / 15 cases PASSED.`

5. **اختبار قاعدة البيانات والتدافع المحلي:**
   ```bash
   sh database/tests/run-local.sh
   ```
   *المخرج:* `PASS: migration, synthetic integrity tests, immutability, RLS and privilege verification`.

---

## 3. مسارات لقطات الشاشة والأدلة البصرية (Evidence Screenshots)

| الشاشة والمقاس | المسار في المستودع | حالة الطفح الأفقي |
|---|---|---|
| الرئيسية (Desktop 1440px) | `.impeccable/evidence/28-wp2/home--desktop.png` | ScrollWidth = 1440px (0px overflow) |
| الرئيسية (Mobile 390px) | `.impeccable/evidence/28-wp2/home--mobile.png` | ScrollWidth = 390px (0px overflow) |
| الدخول (Desktop 1440px) | `.impeccable/evidence/28-wp2/login--desktop.png` | ScrollWidth = 1440px (0px overflow) |
| الدخول (Mobile 390px) | `.impeccable/evidence/28-wp2/login--mobile.png` | ScrollWidth = 390px (0px overflow) |
| القبول (Desktop 1440px) | `.impeccable/evidence/28-wp2/admissions--desktop.png` | ScrollWidth = 1440px (0px overflow) |
| القبول (Mobile 390px) | `.impeccable/evidence/28-wp2/admissions--mobile.png` | ScrollWidth = 390px (0px overflow) |
| الشهادات (Desktop 1440px) | `.impeccable/evidence/28-wp2/certificate--desktop.png` | ScrollWidth = 1440px (0px overflow) |
| الشهادات (Mobile 390px) | `.impeccable/evidence/28-wp2/certificate--mobile.png` | ScrollWidth = 390px (0px overflow) |

---

## 4. حالة الانتقال للحزمة التالية
- تم استيفاء كافة بوابات WP-2 بنسبة 100% وبالأدلة الرقمية والبصرية القابلة للإعادة.
- البوابة مفتوحة ومؤهلة معمارياً لفك الحظر عن الحزمة التالية: **WP-3 (P1 — التناسق: توكِنز، أزرار، بادجات، جداول)**.
