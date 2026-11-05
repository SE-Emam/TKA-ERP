# 29 — بروتوكول العمل المشترك على المستودع (Shared Multi-Contributor Protocol)

**التاريخ:** 2026-11-05 · **صاحب القرار النهائي:** المالك / المهندس المعماري · **الوثيقة:** ملزمة لكل مساهم في هذا المستودع

---

## 0. الغرض

Any parallel work on this repository may involve any number of contributors — humans, AI assistants, CI workers, reviewers — of varying permission sets, life spans and scopes. This protocol is contributor-agnostic: it binds any actor who touches the tree, and it stays valid as the set of contributors changes.

Three governing rules:

**(أ) العزلة قبل لمس الملف** — لا عمل داخل نطاق ↔ شجرة مشتركة إلا بعزل معلن وتسجيل للنطاق.
**(ب) ملكية الملف = صلاحية تحريك الملف** — لا تعديل ولا رجوع ولا التزام خارج نطاق مُسجّل للمالك.
**(ج) الإنصاف قبل أي ادعاء نجاح** — لا يُعلن أي فحص ناجح قبل تشغيله الفعلي، ولا يُلتزم باسم شخص خارج صلاحيته، ولا تُطمس بصمة فاشلة.

## 1. نطاق التطبيق

- ينطبق على كل ملف في المستودع، وعلى كل فرع و`main` و`28/*` وأدلة التحقق داخل `.impeccable/` والاختبارات والبصمات.
- ينطبق على كل مساهم مهما كانت هويته أو مساره التقني — الشيء الوحيد الذي يهم هو ما هو مسجّل في تسجيل المهمة (§2).
- لا يسقط أي حق للمالك في التفويض المباشر بتعديل ملف بعينه، لكن التفويض يجب أن يسمّي الملفات تحديدًا (§5).

## 2. التسجيل حسب المهمة فقط (لا هوية دائمة ولا نطاق مفتوح)

التسجيل يحدث **لكل مهمة/حزمة** على حدة، ويحمل فقط ما تحتاجه المهمة. هذا الجدول يمثّل **الحالة العملية الحالية** — متعة والكشف الفعلي لا من أذن أحد:

| المهمة / الحزمة | النطاق الدقيق للملفات (مسترجع من السجل) | الفرع / Worktree | من سجّل المهمة | الحالة عند آخر تعديل (السلطة العليا للتأكيد هي المالك) |
|---|---|---|---|---|
| `[26-WP-HEADER-PANEL-COMPACT]` | `src/styles/workspace-header.css` (جديد) · `src/app/App.tsx` · `src/features/student/StudentProfileDashboard.tsx` · `src/features/workspaces/RoleWorkspace.tsx` · `17-visual-baseline.sha256` · `tests/verify-mobile-header-actions.ts` | `main` (شجرة موحدة — عمل قيد التنفيذ) | الوكيل المُنفّذ لسجل `[26-WP-HEADER-*]` | مغلق (ملتزم b0508a5) · البوابات لم تُراجع من كاتب الجدول |
| `[26-WP-HEADER-ALL-PAGES-HAMBURGER]` | نفس السلسلة السابقة (`App.tsx`, `workspace-header.css`) — يشترك بها | `main` | نفس الوكيل | مغلق (ملتزم b0508a5) |
| `[26-WP-HEADER-MOBILE-ACTIONS-TABLET-PHONE]` | `src/styles/workspace-header.css` · `src/app/App.tsx` · `src/features/student/StudentProfileDashboard.tsx` · `src/features/workspaces/RoleWorkspace.tsx` · `17-visual-baseline.sha256` · `tests/verify-mobile-header-actions.ts` | `main` | نفس الوكيل | مغلق (ملتزم b0508a5) |
| `[26-WP-UNIFIED-FOOTER-ALL-PAGES]` | `src/app/App.tsx` · `17-visual-baseline.sha256` · `.impeccable/evidence/unified-footer-2026-11-04/` | `main` | نفس الوكيل | مغلق (ملتزم b0508a5) |
| `[26-WP-WORKSPACE-COMPACT-FOOTER]` | ملفات تشمل الفوتر المدمج للمساحات العاملة (تُنتزع بالكامل من السجل عند التسليم النهائي — الملف لم يُفتح كاملًا لدقة السطور في هذا الجدول) | `main` | نفس الوكيل | مغلق (ملتزم b0508a5) |
| `[26-WP-TECH-MAKERS-PAGE]` | `src/app/publicPages.tsx` (وفق سجل التسليم: لا ملف آخر) | `main` | الوكيل المُنفّذ لـ`[26-WP-TECH-MAKERS-PAGE]` | مغلق (ملتزم b0508a5) |
| `[26-WP-TECH-MAKERS-STATIC-PAGE]` | `web/pages.js` + أي إعادة حساب بصمة مرتبطة | `main` | الوكيل المُنفّذ لذلك الصفحة | مغلق (ملتزم b0508a5) (التوثيق يذكر «إذن المالك لملف واحد» — يتأكد المالك) |
| `[26-WP-ABOUT-PAGE-REFINEMENTS]` | `src/pages/AboutPage.tsx` · `src/pages/about-page.css` · `.impeccable/evidence/about-page-2026-11-04-refined/` | `main` | الوكيل المُنفّذ لمجموعة صفحة من نحن | مغلق (ملتزم b0508a5) |
| `[29-ABOUT-PAGE-REMOVE-INDICATORS]` | `src/pages/AboutPage.tsx` · `src/pages/about-page.css` · `17-visual-baseline.sha256` | `main` | نفس المجموعة | مغلق (ملتزم b0508a5) |
| `[30-ABOUT-PAGE-REFINEMENTS-V2]` | `src/pages/AboutPage.tsx` · `src/pages/about-page.css` | `main` | نفس المجموعة | مغلق (ملتزم b0508a5) |
| `[31-ABOUT-PAGE-CENTER-STORY]` | `src/pages/about-page.css` | `main` | نفس المجموعة | مغلق (ملتزم b0508a5) |
| `[32-ABOUT-PAGE-MOBILE-CALLOUT-SCALING]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-page-2026-11-04-refined/50-53*.png`) | `main` | نفس المجموعة | مغلق (ملتزم b0508a5) |
| `[33-PROGRAMS-COMPACT-FOOTER-AND-TRANSPARENT-MOBILE-ICONS]` | `src/app/App.tsx` · `src/styles/workspace-header.css` · `17-visual-baseline.sha256` | `main` | الوكيل المُنفّذ لذلك الحزمة | مغلق (ملتزم b0508a5) |
| `[48-TE-JOURNEY-FULLWIDTH-FIX]` | `web/tech-english.css` · `web/pages.js` (+ بصمته) · `src/app/publicPages.tsx` · `17-visual-baseline.sha256` · `.impeccable/evidence/te-journey-fixed/` | `main` | هذا الوكيل | **مغلق** — حل الاختفاء تحت الخلفية وفصل الحاوية `.te-journey-viewport` وعرض البطاقات 100% فرديًا بلا تلصص · بواباته: shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 · Playwright 8 سيناريوهات |
| `[43-ADMISSIONS-FORM-FIELDS]` | `src/app/publicPages.tsx` (AdmissionsPage only) · `src/pages/admissions-form.css` (جديد) · `.impeccable/evidence/admissions-form-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — ملتزم `7034d8a` · تسعة حقول + تحقق · قائمة الكورسات مفلترة حسب العمر · PII لا يُخزَّن |
| `[44-STATIC-ADMISSIONS-MIRROR]` | `web/pages.js` — `renderAdmissions` ثنائي اللغة + فلتر عمر + تسعة حقول · `17-visual-baseline.sha256` · `.impeccable/evidence/static-admissions-2026-11-05/` | `main` | هذا الوكيل | **مغلق ملتزم** |
| `[42-ABOUT-STORY-MSG-BLUE]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-story-msg-blue-2026-11-05/`) | `main` | هذا الوكيل | **مغلق** |
| `[47-PUBLIC-PROGRAM-CATALOG]` | `supabase/migrations/20261112000000_public_program_catalog.sql` · `src/app/publicPages.tsx` · `.impeccable/evidence/admissions-digitalization-20-30-2026-11-05/` | `main` | هذا الوكيل | **مغلق محليًا** — DB harness PASS · shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 · تطبيق البعيد يحتاج access token |
| `[46-DIGITALIZATION-AGE-20-30]` | `web/pages.js` (+ إعادة حساب بصمته فقط) · `.impeccable/evidence/admissions-digitalization-20-30-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 |
| `[45-ADMISSIONS-PROGRAM-FIRST-AGE]` | `src/app/publicPages.tsx` · `web/pages.js` (+ إعادة حساب بصمته فقط) · `.impeccable/evidence/admissions-program-first-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 |
| `[44-ADMISSIONS-INPUT-VALIDATION]` | `src/app/publicPages.tsx` · `src/pages/admissions-form.css` · `web/pages.js` (+ إعادة حساب بصمته) · `.impeccable/evidence/admissions-validation-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 |
| `[43-ADMISSIONS-RED-ERROR-MESSAGES]` | `src/components/shared/StatusPanel.tsx` · `src/styles/tokens.css` · `src/pages/admissions-form.css` · `src/app/publicPages.tsx` · `web/pages.js` (+ إعادة حساب بصمته) · `.impeccable/evidence/admissions-red-errors-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 |
| `[42-ADMISSIONS-WIZARD-PROGRESSBAR]` | `src/app/publicPages.tsx` · `src/pages/admissions-form.css` · `web/pages.js` (+ إعادة حساب بصمته) · `.impeccable/evidence/admissions-progressbar-2026-11-05/` · `20-agent-execution-ledger.md` | `main` | هذا الوكيل | **مغلق** — بواباته: shasum 39/39 · typecheck 0 · build 0 · npm test 15/15 |
| `[41-ABOUT-HERO-COPY-REWRITE]` | `src/pages/AboutPage.tsx` (سطرين فقط) | `main` | هذا الوكيل | **مغلق** — ملتزم `dd66685` |
| `[40-ABOUT-HERO-BOTTOM-ANCHOR]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-hero-bottom-2026-11-05/`) | `main` | هذا الوكيل | **مغلق** — `.hero-about { align-items: flex-end }` بحسب التصميم الجديد في `e20d71c`؛ النصوص تثبت في أسفل الهيرو |
| `[39-ABOUT-HERO-PHONE-LOWER]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-hero-phone-lower-2026-11-05/`) | `main` | هذا الوكيل | **مغلق ملتزم** — كتلة النصوص على الهاتف 140→182px (+30%) استجابةً لملاحظة المعاينة على /ar/about، مع بقاء h1 واحدًا وبلا تمرير أفقي |
| `[38-ABOUT-CEO-TECH-TITLE]` | `src/pages/AboutPage.tsx` (سطر عبارتين فقط) | `main` | هذا الوكيل | **مغلق** |
| `[37-ABOUT-HERO-LOWER-VEIL]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-hero-lower-2026-11-05/`) | `main` | هذا الوكيل | **مغلق ملتزم** — كتلة النصوص والزر منخفضة للأسفل؛ التظليل قطري مرتبط بالنص خلف النصوص لإظهار أوجه الطلاب أعلى — التزم عبر بواباته |
| `[36-ABOUT-HERO-EYEBROW-CTA]` | `src/pages/AboutPage.tsx` (حذف Eyebrow الهيرو) · `src/pages/about-page.css` (تمديد مقاييس الزر) · `.impeccable/evidence/about-hero-cta-2026-11-05/` | `main` | هذا الوكيل | **مغلق** — مُلتزم `8ff57f9` |
| `[35-ABOUT-HERO-SHADE-DARK]` | `src/pages/about-page.css` (+ `.impeccable/evidence/about-hero-shade-2026-11-05/`) | `main` | هذا الوكيل | **مغلق ملتزم** — تدرّج ظلي داكن واعٍ للاتجاه في قالب الهيرو (RTL ≠ LTR) + تشديد التدرج على التابلت والهاتف — يُلتزم هذه الجولة مع بواباتها |
| `[34-ABOUT-PAGE-MERGED-SECTIONS]` | `src/pages/AboutPage.tsx` · `src/pages/about-page.css` (+ `.impeccable/evidence/about-merged-2026-11-05/`) | `main` | هذا الوكيل | **مغلق ملتزم (بإشراف المالك)** — الالتزام يضم أيضًا تعديلات الجار غير الملتزمة في الملفَين نفسيهما `([26..32-ABOUT-PAGE-*])`؛ البوابات في هذه الجولة: shasum 39/39 OK · typecheck exit 0 · build exit 0 · npm test 15/15 PASSED |
| `[28-WP-5]` **مُنجز** | `src/hooks/useModalTrap.ts` · `src/features/admin/AdminWorkspace.tsx` · `src/features/admissions/AdmissionsActionManager.tsx` · `src/features/finance/*` (2 ملفات) · `src/features/trainer/*` (3 ملفات) · `src/features/workspaces/RoleWorkspace.tsx` · `src/app/App.tsx` · `17-visual-baseline.sha256` · `.impeccable/evidence/28-wp5/` · `20-agent-execution-ledger.md` | `main` (ملتزم: `34145d6`, `bb2722b`) | هذا الوكيل | **مغلق** — بواباته محققة ومسجلة |
| `[28-PUBLIC-HERO-SIZING]` **مُنجز** | `web/styles.css` · `17-visual-baseline.sha256` · `.impeccable/evidence/public-hero-sizing-2026-11-04/` | `main` (ملتزم: `768cdd4`, `ae3a296`) | هذا الوكيل | **مغلق** — البصمة أعيد حسابها بالإذن الملزمة بالملف |

القواعد:
1. **لا تسجيل عام بالمستقبل**؛ كل حزمة لها صفها أو لا وجود لها.
2. قبل أول لمسة: أضف صف المهمة commit واحد (أو طلب موافقة للمالك) يحدد الملفات بدقة.
3. المساهم بلا صف = بلا صلاحية على أي ملف؛ لا تسجيل، لا وصول، لا التزام.
4. انتهاء المهمة = إقفال الصف وتسوية البصمة والالتزام — التسجيل يُغلق ولا يرحل معه.
5. تغيير النطاق داخل المهمة = تحديث الصف (نفس آلية التسجيل)، لا نطاق مفتوح عام.
6. لا نسمّي أحدًا خارج نطاقه ولا ننقل مسؤوليات من غير علم صاحبها.
7. **التحرير الحالي للجدول**: السطور أعلاه محتسبة من `20-agent-execution-ledger.md`. **أضيفت كافة إليها وأغلقت في الالتزام الموحد `b0508a5`** بتاريخ 2026-11-05, وجاءت بعد تحقّق البوابات الأربع على الشجرة (بصمة 39/39 OK · typecheck 0 · build 0 · npm test 15/15). الجدول لم يعد يسجل حالة نشطة — كل صف مرجعي فقط.

## 3. العزل: `worktree` أو فرع مستقل (العزل أهم من سرعة التسليم)

- أي مساهم يعمل على نسخة عزل خاصة: `git worktree add ...` أو فرع مستقل من نفس `main`، وقمة التفرع مرجعية للتكامل.
- الشجرة الأصلية الموجودة في `/Users/emamabdullaziz/Desktop/new` مكان المراقبة والدمج المُعدّ فقط، لا موقع عمل لفريق متعدد.
- أي تعديل يدوي (`checkout`, `restore`, `reset`, `stash pop/drop`) على ملف في نطاق مساهم آخر ممنوع مطلقًا.

### 3.أ — الاستثناء 3.أ السابق (أُلغي بتاريخ 2026-11-05 بقرار المالك)

بعد الالتزام الموحد `b0508a5`، دمجت جميع الحزم الجارية في `main` وتمرّت البوابات الأربع خضراء (البصمة 39/39 OK · `typecheck` 0 · `build` 0 · `npm test` 15/15). أُلغي الاستثناء «الشجرة الموحدة تحت المراقبة» المُوقّع بتاريخ 2026-11-05 وسُجّل إلغاؤه في `20-agent-execution-ledger.md`. يعود العمل الى قواعد §3: عمل إلزاما بنسخ worktree معزولة أو بفروع مستقلة عن `main`.

## 4. ملكية الملفات وتقاطع النطاقات

- المسجل هو صاحب الصلاحية على نطاقه فقط. أي تقاطع بين نطاقين يُحل بالتسجيل حسب المهمة والموافقة المُحكمة للمالك.
- الحد الأدنى الملزم:
  - `design-preview/` — مقفول على المالك حصرًا.
  - `web/` — النموذج الساكن: `web/pages.js`, `web/styles.css`, `web/*.html` **محمية بالبصمات**؛ التعديل فقط بإذن يسمّي الملف ويعيد بصمته (§5).
  - `src/` — نطاقات تُقسّم حسب الحزم/المهام والمتصلة بالتسجيل لكل مهمة (§2).
  - `17-visual-baseline.sha256` — المراقبة على عاتق الجميع والملكية بالمالك §5.
  - `20-agent-execution-ledger.md` — إلحاق فقط؛ الفاعل يكتب مدخل حزمته فحسب (§8).
  - `.impeccable/` — أدلة موقوتة لكل حزمة؛ لا أحد يمحو دليل حزمة أخرى.
  - `tests/` — أدوات التحقق وفق النطاق المُسجّل فقط.

## 5. البصمات `SHA-256` — هذا أعلا مستوى، لا يوجد تجاوز عبر إذن عام

`17-visual-baseline.sha256` يملأ الهوية البصرية كاملة. القاعدة:
1. لا مدخل يتغير إلا بإذن المالك يسمّي **الملف الوحيد** + سبب موثق في نفس الجولة.
2. يُعاد حساب بصمة الملف المعني فقط؛ تُسجّل القيمتان القديمة والجديدة.
3. لا تُصحح بصمة لتغطية تغيير غير مصرح به. الفشل يُرمى ولا يُطمس.
4. أي فشل `shasum -a 256 -c 17-visual-baseline.sha256` = بوابة فاشلة؛ لا تُغلق حزمة به أبدًا ولا يُدّعى PASS.
5. الحل إذا فشل: إما رجوع "ملفك" إلى HEAD، أو إذن المالك ببصمة جديدة مع السبب.
6. أي مساهم يحسب بصمة بدون ملف مصرح به = مخالفة، تُمسّ حزمته بالكامل ويُجبر الملف إلى HEAD.

## 6. دورة الجولة داخل أي نطاق (خطوات ملزمة لأي مساهم)

1. **قراءة قبل الكتابة:** اقرأ `AGENTS.md`، `19-visual-system-contract.md`، `16-agent-work-orders.md`، وحزمتك السابقة في `20-agent-execution-ledger.md`.
2. **إعلان صريح قبل أول لمسة:** أضف صف المهمة (PKG-id، الملفات بالدقة، الفرع/Worktree) إلى جدول التسجيل (§2).
3. **العمل:** فقط ما في نطاقك؛ إذا اكتشفت مدخلًا خارج نطاقك → توقف واطلب إذن المالك بالملف محددًا بدل تعديله.
4. **الفصل الالتزامي:**
   - المرجع `git add <مسار1> <مسار2> ...` حصرًا؛ ممنوع `.` و`-A` و`add --sparse` للوصول لنطاق الغير.
   - التزام برسالة واضحة تشرح الحزمة.
5. **السجل:** إلحاق حصرًا لمذكور حزمتك في نهاية الملف، بلا تعديل أو نسخ مداخل أي مساهم آخر.
6. **التسليم بالمراجعة:** تقرير القبول يتضمن المخرَج + الدليل + القيود المسجلة؛ لا تُقترح نجاح بنية غير محققة.

## 7. البوابات الملزمة قبل أي تسليم (لا إعلان نجاح قبلها)

```bash
shasum -a 256 -c 17-visual-baseline.sha256   # يجب أن يكون exit=0
npm run typecheck                             # exit 0 بلا أخطاء
npm run build                                 # exit 0
npm test                                      # 15/15 (إن كان النطاق يمرّ على قاعدة البيانات)
```

أي مخرج تلصقه كاملًا، لا تُخمّنها. اكتشاف بوابة فاشلة = إخطار المالك فورًا + تعديل الجولة نفسها؛ لا تُعلن نجاح.

## 8. سجل التسليم المشترك — إلحاق فقط

`20-agent-execution-ledger.md` يتطور بكثرة من جميع المشاركين. القاعدة:

- إلحاق حصرًا، لا تعديل ولا حذف ولا تنسيق لغير مذكور حزمتك.
- إلحاق مدخل عبر `git add -p` واختيار سطورك `y` — وتجاهل أسطر الغير `n`:

  ```bash
  git add -p 20-agent-execution-ledger.md
  git status --short   # تأكد أن ما أُضيف هو نطاقك فقط
  ```

- لا تُدخل اسم غيرك في حزمتك ولا تُزيّن مداخل الغير صفحاتك.
- لا تُسلم حزمة دون مدخل سجلها.

## 9. التزامات متعارضة؟ — قانون الحل

1. **تعديل غير مصرح به في ملف بصمته محمية أو خارج النطاق:** يُنكر، ويسترجع الملف ويؤجّل الحزمة لحين تقنين المالك للسبب.
2. **سباق على ملف مشترك:** الأسبقية لمن سجّل النطاق أولًا؛ الآخر يتوقف ويطلب إذنًا كتابيًا.
3. **التزام يحتوي ملفات ليس عليها نطاق:** تُراجَع الحزمة، وُيفصل ويُلتزم التحديد المطابق للنطاق، والفائض يُلغى.
4. **NO-RESET خارج النطاق:** `git checkout --`, `git restore`, `git reset --hard|--mixed` على نطاق لا تملكه ممنوع بأي ظرف، مهما بدا الخطأ الآخر.
5. **الالتزام بأخطاءك:** ليس التراجع خيار؛ الإخطار الصريح المُبكر للمالك أولى من إعلان نجاح وهمي.
6. من خالف النطاق بإرادته: الحزمة تُجمّد ويُسلّم الملف المعنون للمالكين معًا للمعالجة.

## 10. التواصل والتسليم

- إعلان البدء والانتهاء داخل سجل التسليم في نفس الجولة.
- أي مخارج خارج نطاقك أو أي شك في صحة نسل ما تراه في الشجرة = سؤال موجه للمالك، لا إجتهاد.
- التكامل بين الفروع/المخرجات يتم بقرار المالك؛ يسبق ذلك سحب الشجرة وعرض الالتغيير لا غير.
- النموذج النهائي المقبول: «مكتمل + دليل + قيود مسجلة»؛ لا «مكتمل» أبدًا.

## 11. قائمة الفحص قبل أي `git commit`

- [ ] كل ملفات الالتزام داخل نطاقي المُسجّل؟
- [ ] لا تراجع/حذف/حذف/تنسيق على مداخل مساهم آخر؟
- [ ] البصمة خضراء أو إذن مسمّى بالملف + توثيق السبب؟
- [ ] `typecheck`/`build`/`test` exit 0 حسب المهمة؟
- [ ] الأدلة مصورة فعليًا ومحفوظة باسم الحزمة داخل `.impeccable/evidence/`؟
- [ ] تقرير القبول بهذا الشكل: أُنجز + دليل + قيود؟

## 12. عقوبات عملية عند المخالفة

- التزام بملف بصمته محمية دون إذن: بوابة حمراء + رجوع إجباري الملف → تأجيل الحزمة حتى تقنين المالك.
- التزام بمداخل مساهم آخر: الحزمة تُلغى، الملف يُفلّل من المداخل غير المشروعة، ويعاد الالتزام.
- إعلان نجاح غير حقيقي: يعتبر عيبًا جسيمًا؛ تعاد أعمال الحزمة وتتوقف حتى استلام تفويض جديد.

القاعدة الذهبية: **لا أحد يفوق هذه الوثيقة في تسميته أو افتراضه؛ التنفيذ والحدود المشروحة هي كل الصواب الوجودي على الشجرة.**

---

**التحديثات:** هذه الوثيقة لها مالك واحد هو المالك/المهندس المعماري. أي تعديل عليها بقرار المالك مع توثيقه في `20-agent-execution-ledger.md`.
