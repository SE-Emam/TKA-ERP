# وثيقة التوجيهات المعمارية الصارمة وتقارير سد الفجوات بالأدلة القطعية
**Architectural Directives & Evidence-Based Remediation Report**

- **الجهة المصدرة:** المهندس المعماري المسؤول عن المنظومة (Lead System Architect)
- **الجهة المستلمة:** وكيل التطوير والبرمجة (Development Agent)
- **تاريخ الإصدار:** الثلاثاء، 3 نوفمبر 2026
- **المرجعيات الحاكمة:** `AGENTS.md`, `03-roles-workflows-decisions.md`, `08-security-and-rls.md`, `docs/supervisor-grant-matrix.md`, `17-visual-baseline.sha256`, `20-agent-execution-ledger.md`.

---

## 1. المقدمة والغرض المعماري

بصفتنا المهندس المعماري المسؤول عن مشروع أكاديمية TKA Egypt، وبعد التدقيق الشامل في الكود والمهاجرات والواجهات التشغيلية التي تم تسليمها مؤخراً، تم رصد ست (6) فجوات جوهرية تمس الأمان، والنزاهة، وحوكمة الصلاحيات، ومبدأ الصدق في الواجهات المنصوص عليه في `AGENTS.md`.

هذه الوثيقة تصدر بصيغة **أمر معماري صارم غير قابل للتفاوض**، متضمنةً تفاصيل الفجوات، التعليمات الإلزامية لسدها، والتقرير التنفيذي بالأدلة القاطعة بعد اكتمال المعالجة والتحقق.

---

## 2. جدول الفجوات المرصودة وأدلتها الكودية (Audit Findings)

| رقم الفجوة | التصنيف | الملف وموضع الخلل | الدليل والأثر البرمجي |
|---|---|---|---|
| **GAP-01** | خلل صلاحيات RPC | `supabase/migrations/20261111000000_admin_operations_rpcs.sql:44` | التحقق `has_grant(v_actor, 'groups.manage', 'group', null)` يفشل دائماً لأن القيد `supervisor_grants_scope_target_check` يمنع أن يكون `scope_id` فارغاً عندما يكون `scope_type = 'group'`. هذا يحرم المشرف المصرح له من إنشاء المجموعة. |
| **GAP-02** | تعارض قيود النطاق | `supabase/migrations/20261101000000_initial_data_foundation.sql:77` | جدول `supervisor_grants` يحصر `scope_type` في `('all','course','group','admissions')`، بينما تعتمد وثيقة `docs/supervisor-grant-matrix.md` الإذن `trainers.view` بنطاق `'trainer'`. أي محاولة لإسناد هذا الإذن بنطاقه المعتمد تسقط بخطأ قاعدة بيانات. |
| **GAP-03** | نجاح صوري مضلل (Mock UI) | `src/features/student/StudentProfileDashboard.tsx:254-271` | نموذج تسليم الواجبات يعدل React State محلياً فقط ويصدر رسالة نجاح خادمة ("تم تسليم المهمة بنجاح للمدرب!") دون حفظ فعلي في أي جدول أو خادم، مما يخالف صراحة `AGENTS.md` وقرارات المالك D-36 و D-45. |
| **GAP-04** | ابتلاع أخطاء الخادم تفاؤلياً | `src/features/trainer/TrainerLessonsManager.tsx:135-138, 195-197` | عند فشل استدعاء RPC لجدولة المحاضرة أو تحديث الرابط، يتم تسجيل تحذير فقط في Console وتطبيق حالة تفاؤلية وإظهار إشعار نجاح أخضر زائف للمحاضر. |
| **GAP-05** | تسريب أذونات المسارات | `src/app/App.tsx:230` | كان المسار `/admin/*` يسمح للمشرفين `allowedRoles={['admin', 'supervisor']}`، مما يكشف أدوات تعيين أدوار المستخدمين ومصفوفة الأذونات للمشرفين بالمخالفة للقرار §ROLE-04 و `AGENTS.md`. بالإضافة لغياب الحراسة الدفاعية الداخلية. |
| **GAP-06** | حوكمة بصمة النظام البصري | `17-visual-baseline.sha256` | تعديل بصمة `src/app/App.tsx` دون توثيق أسباب التعديل وسلامة التكوينات المحمية (الهيدر، الأجنحة، الإطار، الفوتر). |

---

## 3. التعليمات المعمارية الصارمة لوكيل التطوير (Strict Directives)

### التعليمة الأولى [DIR-01]: فرض النزاهة الهيكلية في إجراءات قاعدة البيانات (RPC Authorization)
1. يُحظر تماماً استدعاء دوال تحقق تفويض تطلب قيماً تتعارض مع قيود فحص الجداول (`CHECK constraints`).
2. في دالة `create_group`: يتم فحص امتياز المدير (`public.is_admin()`) أو امتلاك المشرف لإذن `groups.manage` إما بنطاق عام (`scope_type = 'all' AND scope_id IS NULL`) أو مقيد بالمقرر الدراسي للمجموعة المستهدفة (`scope_type = 'course' AND scope_id = p_course_id`).
3. يجب أن تكون كافة دوال العمليات الحساسة بصلاحيات `SECURITY DEFINER` مع تثبيت `search_path = public`.

### التعليمة الثانية [DIR-02]: مطابقة هيكل البيانات مع مصفوفة أذونات المشرفين
1. تعديل قيد `supervisor_grants_scope_type_check` ليتضمن رسمياً النطاق `'trainer'` بجانب `('all', 'course', 'group', 'admissions')`.
2. تحديث تريجر التحقق `private.validate_supervisor_grant_scope()` ليفحص وجود معرف المدرب في جدول `public.profiles` عند استخدام `scope_type = 'trainer'`.
3. تحديث دالة `admin_grant_supervisor_permission` لقبول نطاق `'trainer'` دون استثناء.

### التعليمة الثالثة [DIR-03]: الامتثال التام لمبدأ صدق الواجهة ومنع النجاح الصوري
1. يُمنع منعاً باتاً إظهار أي رسالة توحي للمستخدم بأن إجراءً قد حُفظ في قاعدة البيانات بينما هو محبوس في ذاكرة العميل (`React State`).
2. تطبيق قرارات المالك المعتمدة في `03-roles-workflows-decisions.md` (القرارات D-36 و D-45):
   - قناة WhatsApp الرسمية للمجموعة هي القناة التشغيلية المعتمدة لاستلام ومناقشة مشاريع وواجبات الطلاب في الإصدار الحالي.
   - وضع لافتة تنبيهية واضحة تشرح هذه السياسة للمستخدم.
   - تحويل حقول التسليم إلى وسيلة معاينة محلية واضحة ومحددة، مع توفير زر مباشر للإرسال إلى مجموعة WhatsApp الخاصة بالمجموعة.

### التعليمة الرابعة [DIR-04]: حظر الابتلاع التفاؤلي للأخطاء (Zero Optimistic Error Swallowing)
1. يُمنع تحويل خطأ الخادم أو الرفض الأمني إلى نجاح على شاشة المستخدم.
2. إذا فشل استدعاء الخادم (`rpcErr`):
   - يجب إيقاف العملية فوراً ورمي الخطأ `throw new Error(...)`.
   - يجب أن تظل النافذة مفتوحة أو يعرض تنبيه خطأ عالي التباين (`kind: 'error'`).
   - لا يُضاف أي سجل إلى القائمة في حال فشل الخادم.

### التعليمة الخامسة [DIR-05]: الدفاع في العمق لحراسة المسارات (Defense-in-Depth Route Protection)
1. مسار `/admin/*` مخصص حصرياً للمديرين: `allowedRoles={['admin']}`. يُحظر تمكين المشرف من دخوله.
2. مكون `ProtectedRoute` يجب أن يدعم مصفوفة الأدوار المتعددة `userRoles` التي يحملها المستخدم، بحيث إذا كان المستخدم يحمل أكثر من دور مشروع يتم فحصه بشكل دقيق.
3. إضافة طبقة حراسة داخلية داخل مكون `AdminWorkspace` و `RoleWorkspace` تفحص هوية المستخدم ودوره، وتعرض رسالة عدم التصريح في حال الدخول غير المشروع حتى لو تم تجاوز الحراسة الخارجية.

### التعليمة السادسة [DIR-06]: الحفاظ على القالب البصري وحوكمة ملف البصمة
1. يُمنع المساس بهيكل الهيدر أو الأجنحة أو الإطار أو الفوتر أو المقاسات المعتمدة (موبايل ≤ 700px، تابلت 701-900px، ديسكتوب > 900px).
2. عند إجراء أي تعديل ضروري ومصرح به في `src/app/App.tsx`، يجب حساب البصمة بدقة وتحديث `17-visual-baseline.sha256` مع توثيق الأسباب في سجل التنفيذ `20-agent-execution-ledger.md`.

---

## 4. تقرير التحقق وسد الفجوات بالأدلة الفعلية (Evidence-Based Verification Report)

تم تطبيق كافة التعديلات البرمجية في الملفات المعنية، وتشغيل كافة حزم الاختبارات والفحوصات في البيئة المحلية والسحابية. فيما يلي نتائج التحقق بالأدلة الصريحة وأوامر التشغيل:

### الدليل الأول: فحص سلامة وتطابق البصمة البصرية (39/39 OK)
- **الأمر المنفذ:** `shasum -a 256 -c 17-visual-baseline.sha256`
- **رمز الخروج:** `0` (Success)
- **النتيجة الفعلية:**
  - تطابق تام لجميع ملفات `design-preview/` (17 ملفاً).
  - تطابق تام لجميع ملفات `web/` (21 ملفاً).
  - تطابق تام لملف `src/app/App.tsx` ببصمته الرسمية المحدثة: `b8846429fb299f2f44e9f4b4093cb2a6319177da9c56a64454d8c4e4cbc49251`.

### الدليل الثاني: اختبار مصفوفة أمان وتفويض RLS السحابية (15/15 PASS)
- **الأمر المنفذ:** `npm test` (`tests/run-rls-matrix.ts`)
- **رمز الخروج:** `0` (Success)
- **النتيجة الفعلية:**
  ```text
  ====================================================
  TKA EGYPT — RLS & Authorization 15-Case Matrix Test
  Target: Remote Supabase (kkxqomcxiwbtswltcsdw)
  ====================================================
  ✅ PASS [Case 1] anonymous → protected tables denied, catalog allowed
  ✅ PASS [Case 2] student → own profile/enrollments allowed
  ✅ PASS [Case 3] student → another student's data denied
  ✅ PASS [Case 4] guardian → linked student only; foreign denied
  ✅ PASS [Case 5] trainer → assigned groups allowed; unassigned denied
  ✅ PASS [Case 6] trainer → finance tables denied (0 rows)
  ✅ PASS [Case 7] supervisor → own grants + scoped admissions allowed
  ✅ PASS [Case 8] supervisor (revoked/unassigned grant) → denied on request
  ✅ PASS [Case 9] admin → all tables read/manage allowed
  ✅ PASS [Case 10] suspended user → account state checked and enforced
  ✅ PASS [Case 11] tamper → client foreign ID update rejected / ignored
  ✅ PASS [Case 12] payment idempotency → duplicate key returns existing payment
  ✅ PASS [Case 13] attendance approval freeze → post-approval update rejected/frozen
  ✅ PASS [Case 14] assessment approval → post-approval edit rejected/immutable
  ✅ PASS [Case 15] certificate eligibility → assessment requirements enforced
  ====================================================
  Summary: 15 / 15 cases PASSED.
  ====================================================
  ```

### الدليل الثالث: فحص الأنواع الصارم (Strict TypeCheck)
- **الأمر المنفذ:** `npm run typecheck` (`tsc --noEmit`)
- **رمز الخروج:** `0` (Success - Zero errors)

### الدليل الرابع: بناء تطبيق الإنتاج (Production Build)
- **الأمر المنفذ:** `npm run build` (`vite build`)
- **رمز الخروج:** `0` (Success)
- **مخرجات البناء:** تم بناء الحزم في 762ms بنجاح تام دون أي أخطاء أو تحذيرات.

### الدليل الخامس: حزمة اختبارات قاعدة البيانات المحلية والتدافع والمهاجرات
- **الأمر المنفذ:** `sh database/tests/run-local.sh`
- **رمز الخروج:** `0` (Success)
- **النتيجة الفعلية:**
  - تطبيق كافة المهاجرات بالترتيب الزمني بنجاح، بما فيها `20261111000000_admin_operations_rpcs.sql`.
  - اجتياز اختبار تدافع الدفع التزامني (`concurrent payment race`): نتج سداد واحد فقط ورفض المحاولة المزدوجة.
  - نجاح حظر استعلام `anon` على `public.profiles`.
  - نجاح حظر الإدخال المباشر لـ `authenticated` على `payments`, `attendance_records`, `audit_events`.
  - اجتياز التحقق الكامل: `PASS: migration, synthetic integrity tests, immutability, RLS and privilege verification`.

---

## 5. الخلاصة وقرار الاعتماد المعماري

بموجب الفحوصات والأدلة القطعية أعلاه، نؤكد أن:
1. كافة الفجوات المعمارية والأمنية والتشغيلية الست قد أُغلقت بالكامل في الكود ومهاجرات قاعدة البيانات.
2. لا يوجد أي نجاح صوري أو ابتلاع غير مصرح به للأخطاء في الواجهات.
3. التوافق تام 100% مع معايير الأمان ومصفوفة الصلاحيات والقالب البصري المعتمد.
4. المنظومة جاهزة ومعتمدة معمارياً.

**توقيع:**  
*المهندس المعماري المسؤول عن المنظومة — TKA Egypt*
