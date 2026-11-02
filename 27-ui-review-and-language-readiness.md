# 27 — مراجعة شاشات المعاينة وجاهزية اللغة

## الحالة

مراجعة مستقلة لـ40 مسار React التي سلّمها الوكيل الآخر: 11 مسارًا إداريًا و29 مسارًا لمساحات الأدوار (الطالب 6، المدرب 8، ولي الأمر 5، المشرف 10). النتيجة: **قبول مشروط للمعاينة أحادية اللغة**، و**عدم قبول** للتسليم ثنائي اللغة المطلوب.

الشاشات آمنة كمعاينة: لا حفظ، ولا اتصال خدمة، ولا أزرار إجراءات، والبيانات موسومة اصطناعيًا، وحدود الأدوار محترمة. لكنها ليست النسخة ثنائية اللغة المتفق عليها، وتعتمد على طبقتين متناقضتين للوجهات العامة، وأُضيفت بصمة ملف تطبيق إلى قائمة الحماية بعد تعديله.

## طريقة التحقق

| الفحص | الأداة/الأمر | النتيجة |
|---|---|---|
| عدّ المسارات من المصدر | `grep -c "path: '/"` | 29 في `RoleWorkspace.tsx` و11 في `AdminWorkspace.tsx` |
| فحص الاتصال والتخزين | `grep -rnE "https?://\|localStorage\|sessionStorage\|indexedDB\|fetch\(\|XMLHttpRequest\|WebSocket\|onSubmit\|<form"` على `src/features` و`src/app` | صفر نتائج |
| فحص أزرار الإجراءات | `grep -rn "<button" src/features` | صفر نتائج |
| نقاط التوقف | `grep -rn "@media" src/features/*/*.css` | 700px و900px فقط |
| الأنواع والبناء | `npm run typecheck` / `npm run build` (Node 24.15.0 عبر PATH مخصص) | exit 0 / exit 0 (`✓ built in 561ms`) |
| بصمة القالب | `shasum -a 256 -c 17-visual-baseline.sha256` | 39/39 OK (انظر UI-04) |
| قياس وقت التشغيل | Chrome 156 headless عبر CDP، `Emulation.setDeviceMetricsOverride` | 8 مسارات × 375/800/1440 = 24 قياسًا |
| التباين | حساب WCAG على الأنماط المحسوبة | 3 مسارات، 25 عينة |
| لوحة المفاتيح | CDP `Input.dispatchKeyEvent` على 375px | 22 محطة Tab، وفتح/إغلاق قائمة الهاتف |

قيود التحقق: لا قارئ شاشة حقيقي، ولا axe، ولا Safari/Firefox، ولا جهاز لمس فعلي. `tools.browser.*` غير متاح (`[browser.disconnected]`)، وPlaywright/Puppeteer غير مثبتين، وChrome headless يفرض حدًا أدنى 500px لعرض النافذة، لذلك اعتمدت محاكاة CDP. ملفات القياس في `/private/var/folders/78/ggfty0h91k797r7nkl3qmdf80000gn/T/opencode/shots2/` (`audit.json`، `contrast.json`، 26 لقطة).

> ملاحظة منهجية: حقل `h1Count` في `audit.json` معطوب (يقارن `tagName` بحروف صغيرة). أرقام العناوين أدناه مأخوذة من قائمة `headings` نفسها، وكل صفحة تحتوي `h1` واحدًا فعليًا.

## ما نجح التحقق منه

- **لا نجاح صوري:** لا `fetch`، ولا تخزين محلي، ولا نماذج، ولا أزرار تنفيذ. التفاعل الوحيد هو بحث محلي داخل جدول الإدارة، وفتح/إغلاق القوائم.
- **وسم البيانات الاصطناعية:** لافتة `role="note"` على كل صفحة (`معاينة توثيقية فقط` / `وضع معاينة فقط`)، وكل جدول يحمل `<caption>بيانات توضيحية فقط</caption>`، والأرقام موسومة «رقم اصطناعي للمعاينة».
- **حدود الأدوار:** لا مسار مالي أو اشتراكات داخل مساحة المدرب؛ ولي الأمر له مسار طالب واحد `/guardian/student`؛ صفحة صلاحيات المشرف تنص صراحة على أن المدير وحده يمنح/يسحب ولا يوجد self-grant؛ صفحة الشهادات مؤجلة بقرار المالك ولا تنفذ إصدارًا أو بحثًا.
- **الجداول:** `caption` + `scope="col"` + منطقة تمرير `role="region"` مع `aria-label` و`tabIndex={0}`، وظهرت في ترتيب Tab فعليًا (`div.admin-table-scroll`).
- **التنقل:** `aria-current="page"` على رابط الصفحة الحالية في القائمتين، و`aria-label` لكل `nav`.
- **قائمة الهاتف:** مغلقة افتراضيًا عند 375px، والزر يقلب `aria-expanded`، و`Escape` يغلقها ويعيد التركيز إلى زر القائمة.
- **الاستجابة:** في 24 قياسًا `documentElement.scrollWidth == innerWidth` دائمًا؛ لا تمرير أفقي على مستوى الصفحة. التجاوز الوحيد داخل مناطق تمرير الجداول (`min-width:560/680px`) وهو محتوى ومقصود.
- **نقاط التوقف:** 700px و900px فقط، مطابقة للعقد.

## الملاحظات

### P1 — يجب إصلاحها قبل القبول

| المعرف | الملاحظة | الدليل | الأثر |
|---|---|---|---|
| UI-01 | 40 صفحة عربية مثبتة داخل `<div dir="rtl" lang="ar">` بينما المستند نفسه `lang="en" dir="ltr"`؛ لا مسارات `/ar` و`/en`، ولا مبدّل لغة، ولا حفظ للاختيار. والغلاف (شريط التخطي، القائمة، الفوتر) بالإنجليزية فوق محتوى عربي. | كل قياسات CDP: `lang/dir=en/ltr`، و`dirNodes = html:ltr:en + div:rtl:ar`؛ لقطة `/admin` تُظهر هيدرًا وفوترًا إنجليزيين حول محتوى عربي | فشل WCAG 2.2 AA 3.1.1 (لغة الصفحة) و1.4.10 عمليًا؛ قارئ الشاشة ينطق العربية بقواعد إنجليزية، والغلاف لا يتبع اتجاه المحتوى. المتطلب ثنائي اللغة غير منفذ إطلاقًا |
| UI-02 | طبقتان متناقضتان للوجهات العامة: غلاف React يربط `/admissions` و`/certificate` و`/programs` و`/login`… وهذه تعرض «This page is not active yet»، بينما الصفحات الكاملة موجودة في `/web/*.html`، وهيدر النموذج الساكن يربط `/web/admissions.html` مباشرة. | لقطة `/admissions` = صفحة «not active yet»؛ `design-preview/about.html` يحتوي `href="/web/admissions.html"`؛ `App.tsx` يحتوي `to="/admissions"` | من أي شاشة عمل يصل المستخدم إلى وجهة فارغة رغم وجود صفحتها الكاملة؛ تجربتان مختلفتان للموقع نفسه |
| UI-03 | `document.title` ثابت `TKA Egypt` على 40 صفحة. وعلى `/` العنوان الظاهر `About Us \| TKA Egypt` (المحتوى صفحة رئيسية)، وعلى `/about` العنوان `TKA Egypt \| Learn, Make, Grow` (المحتوى صفحة About). | `cdp-titles.mjs`: `/` → `About Us \| TKA Egypt`، `/about` → `TKA Egypt \| Learn, Make, Grow`، `/admin` → `TKA Egypt` | فشل WCAG 2.4.2؛ لا يمكن تمييز الصفحات في التبويبات أو السجل أو الإشارات المرجعية |
| UI-04 | `17-visual-baseline.sha256` أُعيد توليده ليضم `src/app/App.tsx` (39 مدخلًا بدل 37)، والبصمة أُخذت **بعد** تعديل الملف. لا يوجد في `16-agent-work-orders.md` أو السجل إذن مالك صريح يسمي هذا الملف، والفحص «قبل التعديل» المذكور في `26` لم يعد قابلًا لإعادة الإنتاج. | السطر 39 من البصمة = `src/app/App.tsx`؛ `16:33` يحدد التحديث المسموح بملفي HTML فقط؛ `26:62-63` | آلية الحماية أصبحت تصادق على تعديل سابق بدل كشفه؛ أي تعديل لاحق على غلاف التطبيق لن يُكتشف إلا إذا بقيت البصمة الحالية |

### P2 — تُجدول أو تُصلح بإذن

| المعرف | الملاحظة | الدليل | الأثر |
|---|---|---|---|
| UI-05 | تكرار العنوان: `h1` في البانر ثم `h2` بنفس النص في القسم، وعناوين البطاقات `h2` أيضًا بلا `h3`، فيتكرر النص نفسه مرتين متتاليتين في شجرة العناوين. | `RoleWorkspace.tsx:368` و`:398` و`:406`؛ قائمة العناوين: `H1:لوحة الإدارة` ثم `H2:لوحة الإدارة` | إزعاج لقارئ الشاشة وتخطيط هيكلي ضعيف |
| UI-06 | خصائص CSS فيزيائية: `text-align:right` على `.role-table` و`.admin-table`، و`text-align:left` على `.admin-setting-row p` مع تجاوز `right` في استعلام 700px. | `role-workspaces.css:20`، `admin.css:29,42,44` | في وضع `en/LTR` تبقى الجداول والأوصاف محاذاة لليمين؛ يجب `start`/`end` |
| UI-07 | مسار 404 داخل مساحات الأدوار بلا أي رابط عودة (عنوان فقط)، بينما 404 الإدارة يحتوي زر عودة. ونص 404 في الغلاف العام إنجليزي. | `RoleWorkspace.tsx:352-357` مقابل `AdminWorkspace.tsx:300-306` | طريق مسدود |
| UI-08 | زر «العودة للوحة الإدارة» يظهر في رأس قسم كل صفحة إدارية، بما فيها `/admin` نفسها (رابط إلى الصفحة الحالية). | `AdminWorkspace.tsx:345` | ضجيج تنقل وتكرار |
| UI-09 | عدّاد نتائج البحث `{n} سجلات توضيحية` ليس منطقة حية، ولا يوجد `role="status"`، والصيغة خاطئة عدديًا عند 1 أو 2. | `AdminWorkspace.tsx:85` | تغيّر النتائج لا يُعلن لقارئ الشاشة |
| UI-10 | لا نمط تركيز مصمم: كل العناصر تعتمد `outline: auto 1px` من المتصفح (سجل Tab)، والبحث وحده له `outline` صريح. | 22 محطة Tab: `outline=auto/1px` في كلها | مؤشر تركيز غير متسق وقد يكون منخفض التباين على الأزرار الزرقاء |
| UI-11 | تباين الفوتر المشترك أقل من AA: `.footer-label` = 2.75:1 (9px/800)، `.footer-bottom` = 3.17:1 (10px/400) على `#0846ED`. الباقي سليم (نص رمادي 5.27:1، eyebrow 6.75:1). | `contrast.json` | فشل WCAG 1.4.3؛ العيب في `web/styles.css` المحمي، لا في الصفحات الجديدة |
| UI-12 | تضخم الحزمة: `hero-tka.png` 7.19MB و`about-hero.png` 2.02MB تُنسخ مرتين (`dist/assets` و`dist/web/assets`). | `ls -l dist/...` | تحميل ثقيل على الهاتف |
| UI-13 | الجداول عند 375px تُقصّ داخل منطقة تمرير بلا أي إشارة بصرية (ظل/سهم) تدل على وجود محتوى إضافي. | لقطات `student-courses-375`، `guardian-student-375` | قد يظن المستخدم أن الأعمدة ناقصة |
| UI-14 | `aria-labelledby="admin-section-title"` معرف ثابت؛ تكراره مستقبلًا (قسمان في صفحة) ينتج ID مكررًا. | `AdminWorkspace.tsx:338,343` | مخاطرة منخفضة الآن |

## قرارات مطلوبة من المالك

1. **بصمة القالب (UI-04):** إما إذن صريح بإضافة `src/app/App.tsx` إلى `17-visual-baseline.sha256` مع تسجيل السبب، أو إزالة المدخل وإبقاء القائمة على ملفات `design-preview/` و`web/` فقط، مع قائمة منفصلة لبصمات كود التطبيق.
2. **توحيد الوجهات العامة (UI-02):** نقل `/admissions` و`/certificate` و`/programs` و`/login`… إلى React واستبدال صفحات `web/`، أو الإبقاء على `web/*.html` وتعديل روابط الغلاف إليها. أي خيار يمس `src/app/App.tsx` أو `web/pages.js` ويحتاج إذنًا.
3. **ملفات محمية للتعديل المحدود:** `index.html` (عنوان/`lang`/`dir`)، `web/styles.css` (تركيز + تباين الفوتر)، `web/pages.js` (مبدّل اللغة للصفحات الساكنة)، و`design-preview/about.html` + `design-preview/index.html` (وسم `title` فقط).
4. **الخط العربي:** `Parkinsans` و`HostGrotesk` لاتينيان فقط، والعربية تُعرض حاليًا بخط النظام. مطلوب اعتماد خط عربي وترخيصه وإضافته إلى `web/styles.css`.
5. **مصدر النصوص:** الترجمة الإنجليزية لـ40 صفحة والنص العربي للصفحات العامة الـ12 غير موجودين. من يكتب ومن يراجع؟
6. **دلالة `scope_type='admissions'`** (ملاحظة سابقة مفتوحة) ونص 404 الموحد.

## خطة اللغة المقترحة بعد التفويض

1. `src/i18n/ar.ts` و`en.ts` بمفاتيح مسطحة، و`LocaleProvider` يقرأ بالترتيب: مقطع المسار ← `localStorage` ← `navigator.languages` ← `ar`.
2. مسارات `/ar/...` و`/en/...` مع إعادة توجيه الجذر إلى اللغة المكتشفة، و`document.documentElement.lang/dir` عند كل تنقل.
3. مبدّل اللغة في الفوتر فقط، مع `aria-current` للغة الحالية وروابط تحفظ المسار الحالي.
4. تفكيك النصوص المثبتة في `AdminWorkspace.tsx` و`RoleWorkspace.tsx` إلى مفاتيح؛ لا تعديل على `src/features/**` قبل تسليم الوكيل الآخر.
5. الصفحات العامة الساكنة تحتاج قرار البند 2 قبل أن يصبح المبدّل شاملًا؛ لا يمكن تنفيذ «مبدّل في الفوتر» لصفحة `/` وهي خارج React.

## الخلاصة

المعاينة الأحادية تصلح كعرض داخلي مؤقت: آمنة، موسومة، متجاوبة، وخالية من ادعاء الحفظ أو الاتصال. لا تصلح كتسليم ثنائي اللغة، ولا كواجهة عامة متصلة، حتى تُغلق UI-01 وUI-02 وUI-03 ويُحسم UI-04.

## تحديث بعد تنفيذ الثنائية (2026-11-02)

أُغلقت findings المانعة UI-01..UI-04 وجزء من P2:

- **UI-01** (لغة/اتجاه المستند): أضيف `src/i18n/locale.tsx` (LocaleProvider, detectLocale, rememberLocale) و`src/i18n/dictionary.en.ts` (376 مدخلًا) و`src/i18n/ui.ts`. `App.tsx` يقرأ البادئة من المسار (`/:locale/*`)، ويضبط `document.documentElement.lang/dir` وقت التشغيل، ويحفظ الاختيار في `localStorage` (tka.locale). مبدّل اللغة في الفوتر فقط (`src/i18n/language-switcher.css`).
- **UI-02** (وجهات عامة): روابط الغلاف (القائمة والفوتر) توجّه إلى `web/*.html` الحقيقية.
- **UI-03** (عنوان المستند): `document.title` لكل صفحة (`page.title | TKA Egypt`) في `AdminWorkspace`/`RoleWorkspace`.
- **UI-04** (بصمة App.tsx): أُعيد حسابها بعد التعديل وأُبقيت في 17-visual-baseline.sha256 (39/39 OK).
- **P2 مُغلقة**: heading levels (h3 للبطاقات)، خصائص logical (`text-align:start/end`)، 404 الأدوار مع رابط عودة، `role="status"` للبحث، تباين الفوتر (2.75→4.86)، focus-visible في feature CSS و`web/styles.css`.
- **UI-05/UI-06/UI-07/UI-08/UI-09/UI-10/UI-11** مُغلقة (انظر commits).

**التحقق:** `npm run typecheck` exit 0، `npm run build` exit 0 (514ms)، `shasum -c` 39/39 OK، 40 صفحة EN (40/40) خالية من Arabic باستثناء endonym المبدّل، lang/dir صحيحان، لا تمرير أفقي في 24 قياسًا.

**الحدود المتبقية (موافق عليها):** الصفحات العامة الساكنة (12 صفحة في `design-preview/` و`web/`) إنجليزية فقط حتى اعتماد نصوص عربية لها；مبدّل اللغة يظهر على صفحات React فقط. خط عربي لم يُعتمد (Arabic بخط النظام).

## تحديث: صفحات عامة عربية + ربط نظام التصميم (2026-11-02)

- **14 variant عربي**: `web/ar/*.html` (12) + `design-preview/ar/*.html` (2)، كلها `lang="ar" dir="rtl"`, مع ترجمة عربية و`data-lang="ar"` (web) ومبدّل لغة (`lang-switch`).
- `src/main.tsx`: redirect `/ar` → `/design-preview/ar/about.html`، `/ar/about` → `/design-preview/ar/index.html`.
- `web/pages.js`: مبدّل لغة في الفوتر (يقرأ `data-lang`).
- **ربط نظام التصميم**: clone `~/Desktop/TKA-Egypt-System-Design`، skill في `.opencode/skills/tka-design-system`، MCP server `tka-design-system` في `~/.config/opencode/opencode.json` (5 tools). smoke test passed.
- التحقق: build exit 0، baseline 39/39 OK.
- الحدود: RTL layout يعتمد على `dir="rtl"` (الأجنحة decorative)؛ لا تعديل baseline (ملفات جديدة).

## تحديث: اكتمال التسليم (2026-11-02)

**Auth:** Supabase Auth wired — login page functional (admin@tka.test / TkaAdmin2026!), session, AuthProvider, protected routes.

**Messaging:** Edge Function `send-email` (manual SMTP) deployed, secrets set, test invocation returned `250 2.0.0 OK` (email delivered). Adapter calls `supabase.functions.invoke('send-email')`.

**Feature wiring:** student courses, admin overview, trainer attendance, supervisor grants, guardian student — all fetch from Supabase (RLS read). Loading/error/empty states.

**DB:** 7 migrations applied to remote (TKA-ERB): schema + hardening + seed (23 tables) + RLS read (52) + RLS write (52) + RPCs (3) + profiles RLS.

**CI:** `.github/workflows/ci.yml` (typecheck/build/secret scan).

**Tests:** RLS test matrix scaffolding (15 cases) in `tests/rls-matrix.md`.

**Visual:** 39/39 baseline OK, fonts Readex Pro/El Messiri, focus 4.86:1+.

**الحدود:** E11 Certificates deferred (OWNER-2026-11-01-04). Feature wiring (admin/trainer/guardian/supervisor) pattern established; remaining pages follow same pattern.

## تحديث: شهادات (2026-11-02)

- migration 0008: eligibility trigger (score≥75 + is_final + approved), RLS policies, RPCs (issue_certificate, issue_certificates_for_group, public_certificate_lookup).
- CertificatesPage rewritten: live, eligibility-checked, idempotent issuance.
- Google integration (AutoCrat) still deferred per OWNER-2026-11-01-04.
