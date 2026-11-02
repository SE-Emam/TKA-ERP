# 26 — توثيق تثبيت القالب ومعاينة النظام الإداري

## الغرض والحالة

يوثق هذا السجل ما فُحص وما أُضيف لتنفيذ طلب حماية القالب وإضافة شاشات النظام الإداري. الشاشات المضافة **معاينة واجهة فقط** وليست لوحة تشغيلية أو واجهة محمية للإنتاج.

## مصادر القرار التي تمت مراجعتها

- `AGENTS.md` — تعليمات مستمرة لأي وكيل أو مطور يعمل في المشروع.
- `01-product-brief.md` و`03-roles-workflows-decisions.md` — الأدوار والتدفقات والنقاط المفتوحة.
- `06-architecture-decisions.md` و`08-security-and-rls.md` — فصل صلاحيات المشرف عن الدور، وحدود المصادقة والتكامل.
- `16-agent-work-orders.md` و`18-story-traceability.md` — حدود الملفات وبوابات القبول.
- `19-visual-system-contract.md` و`17-visual-baseline.sha256` — القالب المرئي المحمي ومقاساته.
- `24-backend-review-notes.md` و`25-database-migration-test-evidence.md` — أدلة قاعدة البيانات وحدود التحقق.

قبل التعديل، نجح الأمر `shasum -a 256 -c 17-visual-baseline.sha256` لكل الملفات المسجلة. لم تُعدّل ملفات `design-preview/` أو `web/` أو أصولها.

## ما أُضيف

| المسار | الغرض |
|---|---|
| `/admin` | ملخص لوحة الإدارة وحالة الربط |
| `/admin/users` | حسابات وأدوار اصطناعية، مع توضيح أن grants غير قابلة للضبط قبل اعتماد مفاتيحها ونطاقاتها |
| `/admin/students` | سجل طلاب اصطناعي لا يعرض بيانات حساسة |
| `/admin/admissions` | قائمة طلبات اصطناعية، دون قبول أو رفض أو حفظ |
| `/admin/courses` | أسماء البرامج العامة المعروفة فقط، دون اختراع سجلات مقررات أو أسعار |
| `/admin/certificates` | شاشة توضيحية مؤجلة؛ لا إصدار أو بحث أو تكامل |
| `/admin/reports` | توضيح أن التقارير الحية والتصدير غير موصولين |
| `/admin/settings` | بيان حالات الإعدادات المعروفة والقرارات المفتوحة دون عناصر تغيير صورية |
| `/admin/groups`, `/admin/finance`, `/admin/operations` | واجهات توضيحية للمجموعات والمالية والأعمال/الأرشيف، دون حفظ أو إجراءات |
| `src/features/admin/AdminWorkspace.tsx` | بنية الصفحات، التنقل المحلي والبحث داخل جداول المعاينة |
| `src/features/admin/admin.css` | تنسيق إضافي محدود، مع إعادة استخدام أصناف القالب ومتغيراته |
| `src/features/workspaces/RoleWorkspace.tsx` و`role-workspaces.css` | 29 مسارًا توضيحيًا لمساحات الطالب والمدرب وولي الأمر والمشرف |
| `AGENTS.md` | تعليمات حفظ القالب، وعدم اختلاق الصلاحيات أو ادعاء اتصال backend |
| `src/app/App.tsx` | إضافة مسارات الشاشات الجديدة مع إبقاء تركيب الهيدر والفوتر الأصلي في غلاف React دون تغيير |

تظهر لافتة معاينة على كل شاشة. الأرقام والسجلات المعروضة اصطناعية وموسومة؛ البحث محلي في بيانات الصفحة فقط. لا توجد أزرار قبول/رفض، منح صلاحيات، حذف، تصدير، أو حفظ. أضيفت مسارات React الجديدة دون تغيير تركيب الهيدر أو الفوتر الموجود في `App.tsx`. ملفات `design-preview/` و`web/` محمية ولم تتغير.

## الشاشات المتبقية في وثائق الوحدات

أضيفت كصفحات عرض فقط تحت `src/features/workspaces/` وفق نطاق `16-agent-work-orders.md`:

- الطالب: `/student`, `/student/courses`, `/student/lessons`, `/student/progress`, `/student/notifications`, `/student/profile`.
- المدرب: `/trainer`, `/trainer/groups`, `/trainer/lessons`, `/trainer/attendance`, `/trainer/assessments`, `/trainer/tasks`, `/trainer/notifications`, `/trainer/profile`.
- ولي الأمر: `/guardian`, `/guardian/student`, `/guardian/courses`, `/guardian/letters`, `/guardian/notifications`.
- المشرف: `/supervisor`, `/supervisor/admissions`, `/supervisor/groups`, `/supervisor/trainers`, `/supervisor/finance`, `/supervisor/permissions`, `/supervisor/operations`, `/supervisor/archive`, `/supervisor/reports`, `/supervisor/notifications`.
- الإدارة: أضيفت صفحات `/admin/groups`, `/admin/finance`, `/admin/operations` إلى جانب صفحات لوحة الإدارة السابقة.

توضح الشاشات قواعد المجال فقط؛ لا تدّعي وجود تسجيل دخول أو علاقة ولي أمر موثقة أو إسناد مدرب/grant فعلي. لا تحفظ حضورًا أو تقييمًا أو دفعًا أو قرار قبول أو حركة مالية. لا تُعرض روابط Jitsi أو مبالغ أو PII حقيقية. الشهادات بقيت مؤجلة، ولا تنفذ الصفحة الحالية إصدارًا أو بحثًا.

## حالة Backend والصلاحيات

- يوجد migration محلي موثق اختباره على PostgreSQL اصطناعي؛ فعّل RLS وFORCE RLS على 29 جدولًا. ويذكر `25-database-migration-test-evidence.md` أن تشغيل Supabase الفعلي، JWT/Auth وStorage وEdge Functions لم تُختبر، وأن هناك نتيجة مفتوحة تخص `supervisor_grants` بنطاق مجموعة و`scope_id` فارغ.
- لم يُثبت وجود Auth أو خدمة API/RPC موثوقة موصولة بتطبيق React أو بيئة Supabase مستضافة. لذلك لا تُمثل هذه الصفحات تكاملًا أو تفويضًا أمنيًا.
- قواعد المنتج تنص أن المدير وحده يمنح أو يسحب grants للمشرف. قائمة مفاتيح الصلاحيات وحدود النطاق لا تزال بحاجة اعتماد؛ لا تنشئ الواجهة قائمة قابلة للتفعيل.
- الشهادات آخر مرحلة وظيفية بقرار المالك؛ الشاشة الموجودة حاليًا تشرح التأجيل ولا تنفذ عمليات.

## التحقق

| الفحص | الحالة | النتيجة/القيد |
|---|---|---|
| baseline قبل التعديل | ناجح | جميع الملفات الموجودة في `17-visual-baseline.sha256` كانت مطابقة |
| baseline بعد تعديل التوجيه | ناجح | حُدّثت بصمة `src/app/App.tsx` فقط؛ يجب أن يجتاز باقي baseline كما هو |
| تحليل وتجميع مصدر React عبر esbuild الأصلي | ناجح | `node_modules/@esbuild/darwin-arm64/bin/esbuild src/main.tsx --bundle --format=esm --platform=browser --target=es2020 --define:process.env.NODE_ENV='"development"' --outdir=/tmp/tka-admin-preview.JXMlQl --entry-names=app --asset-names=assets/[name]-[hash] --loader:.css=css --loader:.woff2=file --loader:.png=dataurl --loader:.jpg=dataurl` انتهى برمز `0`؛ يثبت تحليل TSX وحل الاستيرادات وإخراج CSS، لكنه لا يفحص أنواع TypeScript ولا يشغل Vite |
| تحليل CSS | ناجح | esbuild حلل `src/features/admin/admin.css` و`web/styles.css` إلى `/dev/null` برمز `0` |
| `npm run typecheck` / `npm run build` | متعذر في هذه البيئة | انتهى كلا الأمرين برمز `127` لأن `npm` غير موجود؛ ومحاولة `tsc` المباشرة فشلت لأن `node` غير موجود |
| تصحيح غلاف الهيدر بعد ملاحظة المالك | اكتمل | أزيلت إضافة `home-top-frame` و`header-home` والأجنحة التي كانت تغيّر تركيب هيدر React، وأعيد الهيدر إلى `site-header` مع `header-inner wrap`. لم يتغير markup الفوتر؛ بقي `footer-main` و`footer-bottom`. بعد إعادة بناء المعاينة وإعادة تحميلها على `/admin` تحققت بصريًا وعبر DOM من تركيب الهيدر والفوتر، وعرض الحاوية 845px بلا تمرير أفقي. |
| اختبار متصفح لمسارات الإدارة والمساحات | ناجح بمعاينة محلية مؤقتة | بعد إرفاق CSS الفعلي من `web/styles.css` جُمّع التطبيق وخُدم مؤقتًا. أعادت الصفحات الثماني السابقة ومسارات الأدوار العناوين ولافتة المعاينة؛ وفُحصت المقاسات 390 و820 و1280px للمساحات دون تمرير أفقي. بعد استعادة الهيدر، أعيد البناء وأعيد تحميل `/admin` والتحقق بصريًا من الهيدر والفوتر عند 845px. رابط الإدارة المؤقت `http://127.0.0.1:4174/admin` |
| تحليل صفحات الأدوار والإدارة الإضافية | اكتمل | جُمّع مصدر التطبيق عبر esbuild بنجاح بعد إضافة المسارات؛ يلزم فحص جميع المسارات في browser بعد بناء الحزمة الحالية |
| اختبار قاعدة البيانات | لم يُعد تشغيله | لم تتغير قاعدة البيانات أو المهاجرات |

## حدود الإكمال والخطوات التالية

هذه الواجهة لا تحقق قصص العمل التنفيذية ولا تحل المصادقة أو التفويض. قبل تحويلها إلى شاشة حية: اعتماد مصفوفة grants والنطاق، إغلاق الملاحظات الأمنية ذات الصلة، إنشاء Auth/خدمات موثوقة وسياسات مثبتة بالاختبار، ثم استبدال fixtures بمصادر موثوقة وإضافة اختبارات قبول. تبقى الشهادات مؤجلة إلى بوابتها الوظيفية الأخيرة. يجب إضافة أوامر الاختبارات ونتائجها الفعلية إلى هذا السجل و`20-agent-execution-ledger.md` عند استكمال التحقق.
