# Initial Security Review — Agent 05

**الحالة:** مراجعة أولية مبنية على وثائق التصميم وSQL starter، وليست شهادة جاهزية أو مراجعة تنفيذية لـmigrations/RPC غير الموجودة بعد.  
**النطاق:** `/new` فقط؛ هذا الملف هو التسليم الوحيد في `security/**`.  
**المرجع:** `16-agent-work-orders.md` يحدد مهمة Security واختبارات القبول في الأسطر 142–150، وملكية `security/**` و`tests/security/**` في 58–84.

## 1. النتيجة التنفيذية

لا يصلح `database/0001_core_schema.sql` وحده كأساس وصول إنتاجي. يفعّل RLS على 29 جدولًا (الأسطر 372–400)، لكنه يصرح صراحةً بعدم تضمين policies أو grants (370–371، 402–403). لا توجد في هذا الملف تعريفات RPC أو triggers أو سياسات Storage. لذلك لا يمكن إثبات سلوك الصلاحيات الفعلي قبل تسليم Backend للمهاجرات والوظائف والسياسات واختبارها محليًا.

الأولوية الأمنية هي إغلاق الوصول الافتراضي والـprivileges، تثبيت هوية الفاعل ونطاقه داخل معاملات موثوقة، فرض روابط المجال العابرة للجداول، وحماية PII والمالية وسجلات الاعتماد. لا يجوز اعتبار إخفاء عناصر الواجهة تفويضًا؛ هذا منصوص عليه في `16-agent-work-orders.md:21`.

## 2. سجل المخاطر

| ID | الأولوية | الخطر / الأثر | الدليل | الضابط المطلوب ومعيار الإغلاق |
|---|---|---|---|---|
| SEC-01 | **P0** | وصول غير مقصود عبر Data API أو أدوار DB بسبب غياب grants/policies أو تجاوز RLS من مالك/دور يتجاوز RLS | `database/0001_core_schema.sql:370-403`؛ `08-security-and-rls.md:9-14,31-45`؛ `13-data-dictionary.md:3,54-56` | تحديد exposed schemas والأدوار؛ revoke للامتيازات الافتراضية؛ grants دقيقة؛ RLS لكل جدول مكشوف؛ عزل جداول الأسرار في schema غير مكشوف. نجاح مصفوفة anon/authenticated/owner/service-role مع رفض كل مسار غير مصرح به. **لا إطلاق قبل الإغلاق.** |
| SEC-02 | **P0** | تزوير الدور أو حالة الحساب أو grant، أو استخدام grant مسحوب/خارج النطاق | `0001:39-56,73-83`؛ `07:50-52`؛ `08:9-14,28,41`؛ `09:19-20,27` | مصدر الصلاحية DB موثوق؛ تجاهل `user_metadata` كمنح صلاحية؛ فحص role + permission + scope + account state داخل كل عملية حساسة؛ فحص grant في وقت التنفيذ. اختبارات role tampering وscope mismatch وsuspended وrevoked grant. |
| SEC-03 | **P0** | كشف الرقم القومي أو بيانات الطالب/ولي الأمر من جدول خاص أو logs/errors/analytics | `0001:23-37,60-71`؛ `06:37,47,53`؛ `07:50,55,75`؛ `08:43,47-52`؛ `09:9,13,35` | لا direct grants لـ`student_private_data` أو `student_blocks`؛ مفاتيح التشفير وHMAC خارج DB؛ الكتابة/القراءة عبر حد خادمي موثوق؛ تنقية logs/errors؛ لا قيمة خام في URL أو analytics. لا يبدأ جمع/بحث production قبل اعتماد إدارة المفاتيح والاحتفاظ. |
| SEC-04 | **P0** | وصول أفقي بين الطلاب أو تجاوز نطاق المجموعة عبر علاقات غير متطابقة | `0001:133-145,177-196,210-230,232-243,305-320`؛ `13:53`؛ `08:35-37` | composite FKs حيث يمكن، وإلا trigger/RPC ذرية تتحقق من تطابق course/group/enrollment/assignment/student/assessment. كل endpoint يشتق هوية المستخدم من جلسة موثوقة ويعيد التحقق من العلاقات. اختبارات cross-student وcross-course وcross-group. |
| SEC-05 | **P0** | تزوير سداد أو ربط دفع باستحقاق/اشتراك آخر، أو تسجيل دفع مكرر تحت التزامن | `0001:257-289`؛ `06:35-36,44`؛ `07:62,76,78`؛ `08:38,57,59`؛ `09:23,28,49` | RPC دفع واحدة بمعاملة مقفلة تتحقق من grant المالي، due، subscription، enrollment، المبلغ الكامل والعملة، وحالة عدم السداد؛ idempotency. لا تحفظ محاولات مرفوضة. اختبار سباق عملي وtampering amount/currency/due_id. |
| SEC-06 | **P0** | تزوير الحضور/التقييم أو تعديل سجل معتمد، أو مدرب غير مسند يكتب/يقرأ بيانات تعليمية | `0001:188-243`؛ `07:59-61,79`؛ `08:24-25,37`؛ `09:21-22,46-48` | قصر الإدخال على trainer assignment فعال ونطاقه؛ اعتماد نهائي عبر إجراء موثوق؛ immutable بعد الاعتماد، والتصحيح append-only مرتبط بالأصل. اختبارات مدرب أجنبي، تعديل بعد الاعتماد، وتكرار الاعتماد. |
| SEC-07 | **P0** | SECURITY DEFINER أو RPC تمنح امتيازًا أوسع من المطلوب أو تتأثر بـsearch_path | لا توجد RPC في `0001`؛ المتطلبات في `08:13-14` و`16:146`؛ مراجعة DBA مطلوبة في `07:84` | كل SECURITY DEFINER لها owner محدود، `search_path` ثابت وآمن، أسماء مؤهلة للمخطط، أقل grants، وفحص `auth.uid()` والـrole/scope/account داخل المعاملة. لا تعتمد على مدخل actor/user_id من العميل. اختبارات استدعاء anon/غير مخول، object shadowing، وتبديل المعرفات. |
| SEC-08 | **P1** | ولي أمر يصل لطالب غير مرتبط أو يقرأ بيانات أكثر من projection المعتمد | `0001:198-208`؛ `07:64`؛ `08:22,34`؛ `09:25` | القراءة عبر view/RPC محدودة تُثبت guardian link نشطًا؛ الربط/الفك إداري موثوق ومدقق. اختبار ولي أمر مرتبط، ولي أمر أجنبي، رابط مسحوب، وطلب ربط ذاتي. |
| SEC-09 | **P1** | كشف عام زائد أو enumeration في certificate lookup بالرقم القومي/رقم الشهادة | `0001:26-37,305-320`؛ `08:39,47-52`؛ `09:11-13`؛ `16:274-276` | endpoint ضيق يعيد projection المعتمد فقط؛ HMAC keyed؛ rate limit ومقاومة enumeration ورسالة موحدة؛ لا كشف profile/رقم قومي؛ تحقق من حالة أهلية/نشر الوثيقة. الشهادات آخر وحدة وظيفية وفق `06:30` و`16:267-282`. **لا تنفذ lookup قبل قرار الخصوصية والعقد العام.** |
| SEC-10 | **P1** | كشف رابط المحاضرة أو ملفات التقييم عبر قراءة الصف أو تخزين عام | `0001:210-219,245-255`؛ `07:68,80`؛ `08:42,45`؛ `09:29,42` | لا إرجاع `meeting_url` من select عام؛ access function تتحقق من العضوية والحالة المالية وlive؛ buckets خاصة وsigned URLs قصيرة العمر ومسارات مرتبطة بكيان مصرح. اختبارات مستخدم غير عضو، hold، درس غير live، وobject path أجنبي. |
| SEC-11 | **P1** | تعديل أو محو audit أو استخدام الأرشفة لمحو أثر actor | `0001:332-353`؛ `07:70,77`؛ `08:29,40`؛ `09:3,31`؛ `06:17` | append-only للـactors؛ الكتابة من trigger/وظيفة موثوقة؛ archive/delete عبر إجراء إداري محكوم بـD-21، ومنع actor من محو حدثه. اختبار UPDATE/DELETE مباشر، archive غير مخول، وأرشفة مزدوجة. |
| SEC-12 | **P1** | تسريب token أو إعادة استخدامه في تصحيح admission أو دعوات/روابط | `0001:106-131`؛ `07:54`؛ `08:44`؛ `09:46` | حفظ hash فقط، single-use، محدود الغرض والانتهاء، إبطال عند الإصدار البديل، عدم ظهوره في logs/referrer. بنية revisions والدعوات غير مكتملة؛ لا تخمين لسلوكها. اختبر replay/expiry/replacement. |
| SEC-13 | **P1** | اختلاف سلوك الانتقالات أو إساءة تغيير حالة admission/enrollment/lesson/payment | `0001:106-122,133-145,210-219,279-289`؛ `09:44-50`؛ `06:23` | RPC transitions محددة بقائمة انتقالات موثقة، تقفل الصف، تسجل actor/time/audit، وترفض final→pending أو mutation مباشر. اختبر كل انتقال مسموح ومرفوض والتزامن. |
| SEC-14 | **P1** | تجاوز حدود المعدل أو تسريب معلومات عبر رسائل الخطأ | `08:51,60`؛ `09:3,13,33-35` | `request_id` فقط في الاستجابة؛ لا PII أو وجود سجل أجنبي في error؛ rate limit على public lookup والتصحيح/الدعوات حسب سياسة معتمدة. حدود المعدل وآلية CAPTCHA/abuse ما زالت **decision-needed**. |
| SEC-15 | **P1** | إساءة استخدام Storage أو رفع/قراءة ملفات خارج ملكية الكيان | `08:45`؛ `07:68,80`؛ `16:146` | private buckets افتراضيًا؛ سياسات Storage تتحقق من actor وعلاقة الكيان؛ signed URL قصيرة العمر؛ منع listing العام. مزود التخزين وسياسة الاحتفاظ التفصيلية **decision-needed**. |
| SEC-16 | **P2** | ضعف قابلية التدقيق أو إساءة استخدام بيانات JSON/metadata/notifications | `0001:237-242,322-368`؛ `08:5,60`؛ `13:31-34` | schema validation وallowlist للحقول؛ منع PII والأسرار من payload/logs؛ فهارس تدعم مراجعة أمنية دون توسيع الوصول. راجع retention/monitoring بعد اعتماد D-21. |
| SEC-17 | **P2** | إعدادات Auth/SMTP/redirect/recovery غير مراجعة | `09:39`؛ `06:12,52` | قبل تشغيل Auth الفعلي: اعتماد redirect/email confirmation/recovery/rate limits/SMTP واختبار إساءة الاسترداد. القنوات وإعداداتها **decision-needed**. |

## 3. قرارات مفتوحة — decision-needed

لا تحوّل البنود التالية إلى افتراضات تنفيذية. يستمر العمل المستقل مع إبقائها بوابات مغلقة:

1. **الخصوصية والاحتفاظ:** مراجعة قانونية لغرض جمع الرقم القومي والعنوان، مدة الاحتفاظ، حقوق التصحيح/الحذف، وسياسة الاحتفاظ النهائية؛ `06:37,43,47,53` و`08:52`.
2. **مفاتيح PII:** مزود KMS/secret، دورة provision/rotation/re-index/restore، وهوية الخدمة التي تملك مفاتيح التشفير وHMAC؛ `06:37,47` و`08:49-52`.
3. **حالات الحساب والـbootstrap:** قواعد الانتقال النهائية، استرداد/إنشاء أول admin، ودعوات الموظفين؛ `06:13,15,23,42,52`.
4. **guardian verification:** مرجع التحقق والقنوات، تغيير/فك الربط، وإجراء معالجة النزاع؛ `06:15,52` و`08:34`.
5. **public certificate projection:** اعتماد ما إذا كان `document_url` عامًا مقصودًا أو signed URL، وحقول النتيجة الدقيقة، ومعدلات البحث ووسائل مكافحة الإساءة؛ `09:13` و`08:51`.
6. **Storage:** المزود، bucket layout، الاحتفاظ، الحد الأقصى/أنواع الملفات وفحص المحتوى؛ `08:45` و`07:80`.
7. **Auth delivery:** مزود البريد/SMTP وإعدادات redirect/recovery/rate limits؛ `09:39` و`06:12`.
8. **Audit retention:** تفسير D-21 وإجراء archive/delete النهائي وصلاحية الأرشيف؛ `06:17` و`07:70` و`09:31`.
9. **معدلات/ضوابط abuse:** عتبات rate limit وCAPTCHA أو بديلها ومتى تُطبق؛ `08:51` و`09:13`.

## 4. خطة اختبارات أمنية قابلة للتنفيذ لاحقًا

هذه حالات اختبار محددة ببيانات اصطناعية فقط. أسماء الجداول/الأعمدة مأخوذة من SQL الحالي؛ يجب تكييف fixtures مع migrations النهائية دون تغيير معنى الاختبار. لا يوجد ادعاء بأن الاختبارات نُفذت في هذه المراجعة.

### 4.1 تجهيز fixtures

أنشئ في قاعدة Supabase محلية نظيفة حسابات اصطناعية منفصلة: `student_a`, `student_b`, `guardian_a`, `guardian_b`, `trainer_a`, `trainer_b`, `supervisor_a`, `admin_a`، وحسابًا suspended. أنشئ كورسين ومجموعتين منفصلتين، enrollment لكل طالب، عضوية لكل enrollment، إسناد trainer_a للمجموعة A وtrainer_b للمجموعة B، due واحدًا واشتراكًا مطابقًا، guardian link موثقًا لـguardian_a/student_a فقط، وgrant محدد النطاق للمشرف A. لا تستخدم بيانات شخصية أو مالية حقيقية.

### 4.2 مصفوفة السماح والمنع

| المورد/العملية | اختبار إيجابي | اختبار سلبي إلزامي |
|---|---|---|
| `profiles` | الطالب يقرأ صفه فقط؛ بيانات العرض المسموح بها | الطالب يقرأ/يعدل ملف طالب B؛ محاولة تعديل حقول هوية/دور |
| `student_private_data`, `student_blocks` | وظيفة خادمية مخولة تنفذ الغرض المحدد دون إرجاع ciphertext/HMAC | anon وauthenticated يقرآن/يكتبان الجدول مباشرة؛ محاولة تخمين HMAC أو قراءة سبب block |
| `user_roles`, `account_states` | admin/مسار bootstrap موثوق يغير الدور/الحالة حسب الإجراء المعتمد | العميل يضيف role لنفسه أو يرفع suspended عبر `user_metadata` أو update مباشر |
| `supervisor_grants` | supervisor A ينفذ العملية داخل scope الممنوح | نفس المشرف خارج scope؛ grant مفقود؛ grant revoked؛ supervisor يحاول إنشاء/تعديل grant |
| `admissions` | طالب ينشئ طلبًا صالحًا دون إرسال role/status | يرسل role/status/reviewer من العميل؛ يعيد استخدام correction token؛ foreign admission id |
| `enrollments`, `group_memberships` | الطالب يقرأ تسجيله؛ مشرف مخول يسكن enrollment في مجموعة من الكورس نفسه | طالب يقرأ enrollment أجنبي؛ وضع enrollment في group لكورس آخر؛ عضويتان فعالتان متزامنتان |
| `trainer_assignments`, `lessons` | trainer A يقرأ/يدخل بيانات المجموعة المسندة أثناء سريان الإسناد | trainer B يصل لمجموعة A؛ assignment منتهي؛ تغيير `trainer_id` أو `group_id` في الطلب |
| `attendance_records` | المدرب المسند يسجل الحضور مرة واحدة قبل الاعتماد | طالب يكتب حضوره؛ مدرب غير مسند؛ duplicate lesson/student؛ update/delete بعد الاعتماد |
| `assessments` | المدرب المسند يقدم تقييمًا جديدًا مطابقًا للـschema المعتمد | trainer غير مسند؛ score خارج 0–100؛ تعديل تقييم معتمد؛ components/version غير صالحين |
| `guardian_links` / projection | guardian A يقرأ projection الخاص بـstudent A | guardian A يقرأ student B؛ رابط revoked؛ guardian يحاول self-link |
| `subscriptions`, `dues`, `payments` | grant مالي ينشئ subscription/due يدويًا ويسجل payment كاملًا مطابقًا | trainer يقرأ/يكتب المالية؛ مبلغ/عملة مختلفان؛ due أجنبي؛ due مدفوع؛ تكرار idempotency key |
| `financial_holds` | مشرف/مدير مخول يضع/يرفع hold بإجراء مدقق | trainer يقرأ السبب؛ العميل يرفع hold؛ تكرار active hold؛ دفع صحيح يرفع hold تلقائيًا |
| `certificates` | admin أو grant إصدار ينشئ سجلًا مؤهلًا عبر المسار المقرر | طالب/مدرب يصدر؛ assessment لا يخص enrollment/student/course؛ إصدار مكرر؛ direct table lookup يكشف سجلات أخرى |
| `notifications`, `notification_outbox` | المستلم يقرأ إشعاره الآمن؛ worker موثوق يعالج outbox | مستلم يقرأ إشعار غيره؛ payload يحوي PII/secret؛ client يغيّر delivery state |
| `audit_events`, `audit_archive` | trigger/function موثوقة تضيف حدثًا؛ admin/grant أرشيف ينفذ D-21 | actor يعمل UPDATE/DELETE؛ actor يؤرشف حدثه؛ أرشفة مزدوجة؛ metadata تحوي PII أو before/after |
| Storage objects | صاحب العلاقة المخول يحصل على signed URL قصير | anon listing/download؛ foreign owner؛ path traversal/تغيير object key؛ استخدام URL بعد انتهاء الصلاحية |

### 4.3 أمثلة تحقق SQL/جلسات قابلة للتكييف

شغّلها في بيئة Supabase المحلية بعد توفير migrations وسياسات الاختبار، مع تبديل JWT claims عبر أدوات الاختبار الرسمية. هذه أمثلة سلوكية؛ لا تعتمد على `SET ROLE` وحده لمحاكاة `auth.uid()` أو claims:

```sql
-- 1) تحقق من أن كل جدول public المتوقع مفعّل عليه RLS.
select n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;

-- 2) تحقق من وجود سياسات لكل جدول مكشوف بعد اكتمال migrations.
select n.nspname, c.relname,
       count(p.policyname) as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p
  on p.schemaname = n.nspname and p.tablename = c.relname
where n.nspname = 'public' and c.relkind = 'r'
group by n.nspname, c.relname
order by c.relname;

-- 3) راجع امتيازات Data API الفعلية؛ أي grant غير متوقع فشل أمني.
select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema in ('public')
order by table_name, grantee, privilege_type;

-- 4) ابحث عن SECURITY DEFINER وتأكد أن لكل واحدة search_path صريحًا.
select n.nspname, p.proname, p.prosecdef,
       p.proconfig, pg_get_userbyid(p.proowner) as function_owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public') and p.prosecdef
order by p.proname;
```

ويجب أن يحتوي test harness على assertions صريحة من النوع التالي (صياغة pseudocode لتوضيح النتيجة المتوقعة؛ اربطها بـpgTAP أو إطار المشروع عند وصوله):

```text
as(student_a): SELECT private_data(student_b)        => DENY
as(trainer_a): SELECT payments                        => DENY
as(guardian_a): SELECT guardian_projection(student_b) => DENY
as(supervisor_a): UPDATE group_outside_scope           => DENY
as(supervisor_a after revoke): privileged_action       => DENY immediately
as(student_a): UPDATE user_roles SET role='admin'      => DENY
as(trainer_b): record_attendance(lesson_in_group_a)    => DENY
as(admin_a): record_payment(due, wrong_amount)         => DENY and no payment row
as(two concurrent authorized sessions): pay_same_due  => exactly one successful payment
as(actor): UPDATE/DELETE audit_events                  => DENY
as(anon): public_certificate_lookup                    => only approved projection or generic no-result
```

### 4.4 اختبار التزامن وidempotency

1. افتح جلستين متزامنتين على due واحد؛ أرسل `record-payment` بنفس due مع idempotency keys مختلفين. المتوقع: نجاح واحد فقط، payment row واحد، والطلب الآخر `409 CONFLICT` أو رمز تعاقدي مكافئ دون صف إضافي.
2. أعد الطلب نفسه بنفس idempotency key؛ يجب ألا ينشأ أثر ثانٍ، ويجب أن تكون الاستجابة متسقة مع عقد الخدمة المعتمد.
3. أرسل amount/currency غير مطابقين، أو due تابعًا لاشتراك آخر؛ يجب رفض الطلب دون أي كتابة في `payments`.
4. نفّذ محاولة إصدار/اعتماد متزامنة للكيان نفسه؛ يجب أن تمنع unique/idempotency التكرار، مع الحفاظ على السجلات التاريخية.

## 5. متطلبات قبول Backend/Data — migrations وRLS وRPC

### 5.1 Migrations والقيود

- تطبق migrations على Supabase محلي نظيف من الصفر وبترتيب قابل لإعادة البناء؛ لا تعتمد على بيانات أو تغييرات يدوية سابقة.
- تفرض القيود المركبة على group/course/enrollment، lesson/assignment/group، attendance/student membership، assessment/trainer assignment، certificate/student/enrollment/course/assessment. استخدم composite FKs حيث تسمح المفاتيح الفريدة، أو trigger/RPC ذرية مع اختبارات tampering؛ لا تكتفِ بفحص الواجهة.
- تفرض القيود المالية: due مرتبط باشتراك قائم؛ amount/currency متطابقان عبر subscription/due/payment؛ العملات المسموحة EGP/SAR/AED فقط؛ payment كامل وواحد لكل due؛ due يدوي فقط في V1؛ لا كتابة لمحاولة مرفوضة. المصادر: `06:27-29,35-36,44`، `07:62,76,78`، `09:23,28`.
- تضبط state transitions وactive-row uniqueness والـimmutability/append-only وفق العقود؛ لا hard delete للسجلات التاريخية العادية.
- لا تعتبر `bytea` دليل تشفير؛ اختبر ciphertext/HMAC عبر الخدمة المعتمدة، تدوير المفاتيح والاستعادة قبل أي PII حقيقي.
- تضاف فهارس مفاتيح العلاقات وحقول سياسات RLS بناءً على استعلامات فعلية وخطة EXPLAIN، مع عدم فتح صلاحيات أوسع لتحسين الأداء.

### 5.2 RLS وdatabase privileges

- جرد كل جدول وview وfunction وschema وbucket، وحدد هل هو exposed أم private، ومن يحتاج أي privilege.
- revoke أي امتيازات عامة أو افتراضية غير مطلوبة؛ grants أقل صلاحية للأدوار المقصودة فقط. فعّل RLS على كل جدول مكشوف، واستخدم `FORCE ROW LEVEL SECURITY` حيث يلزم بعد مراجعة أثره على المالك والوظائف والمهام الخلفية.
- لا تمنح anon/authenticated وصولًا مباشرًا إلى `student_private_data`, `student_blocks`, `user_roles`, `account_states`, `supervisor_grants`, أو audit/finance الحساسة؛ أي استثناء projection يجب أن يكون مقصودًا ومحدودًا.
- لا تعتمد على RLS وحده لحماية عمليات owner أو أدوار `BYPASSRLS`؛ قلل ملكية الجداول والوظائف، وافصل أدوار migration/runtime/worker، ووثق أي bypass مبرر.
- كل مورد محمي له اختبار سماح واختبار رفض؛ المصفوفة تشمل anon، owner، foreign owner، كل role، suspended، missing grant، revoked grant، scope mismatch، وتلاعب المعرفات. هذا شرط قبول مباشر في `16:146-148` و`08:54-61`.
- إثبات فوري لسحب grant: بعد commit للسحب، يفشل الطلب التالي حتى لو كانت جلسة المستخدم ما زالت صالحة؛ لا تعتمد على cache صلاحيات طويل العمر.

### 5.3 RPC وEdge Functions

- كل mutation حساس له عقد مدخلات/مخرجات وأخطاء ثابت؛ لا يقبل role/status/actor identity من العميل كحقيقة.
- يستخرج الفاعل من جلسة موثوقة (`auth.uid()` أو آلية خدمة موثقة)، ويعيد فحص account state + role + permission + scope + ownership داخل المعاملة نفسها.
- معاملات متعددة الصفوف تستخدم locking مناسبًا وتضمن all-or-nothing وidempotency؛ لا يوجد نجاح جزئي غير موثق.
- كل `SECURITY DEFINER` له `search_path` ثابت، owner محدود، أسماء جداول/دوال مؤهلة، revoke execute افتراضي ثم grant صريح، ومراجعة عدم وجود SQL injection أو object shadowing.
- لا ترجع RPC إلا projection اللازم؛ لا تعيد ciphertext/HMAC أو مفاتيح أو بيانات طالب آخر أو أسباب حجب داخلية. الأخطاء لا تكشف وجود سجل أجنبي ولا PII؛ `09:33-35`.
- `get-lesson-access` لا يعيد الرابط إلا بعد التحقق من الطالب والعضوية النشطة والأهلية المالية وكون الدرس live؛ لا يعيد سبب الحجب (`08:42`, `09:29`).
- certificate lookup مؤجل حتى اعتماد projection وHMAC ومعدل الطلبات وسياسة الوثيقة؛ `08:39,47-52`, `09:11-13`.

### 5.4 Storage وlogging وoperations

- buckets الخاصة افتراضية؛ كل object access مربوط بكيان وفاعل مصرح؛ signed URLs قصيرة العمر؛ لا public listing (`08:45`).
- لا PII أو أسرار أو tokens أو before/after في logs/analytics/errors؛ request/correlation IDs لا تحتوي بيانات تعريفية (`09:3,35`, `07:70`, `08:51`).
- اختبر انتهاء signed URL، إبطال token، rate limit، retries/idempotency، وسحب grants؛ راجع عدم تسريب الأسرار في build artifacts أو logs.
- لا اتصال إنتاج أو نشر ضمن هذا التسليم؛ الاختبارات محلية وببيانات اصطناعية فقط (`16:18-22`).

## 6. بوابة قبول أمنية قابلة للتوقيع

لا تعتبر الشريحة مقبولة حتى تتحقق جميع البنود التالية:

- [ ] كل migration تنجح من قاعدة نظيفة، مع قيود المجال المركبة واختبارات رفض التلاعب.
- [ ] لكل جدول/عرض/دالة/Storage object تصنيف وصول موثق وprivileges دقيقة وRLS/سياسة مناسبة.
- [ ] جميع حالات مصفوفة anon/owner/foreign/all roles/suspended/missing+revoked grant ناجحة بالنتيجة المتوقعة.
- [ ] المدرب ممنوع من المالية؛ ولي الأمر ممنوع من طالب آخر؛ المشرف خارج scope ممنوع؛ سحب grant نافذ فورًا (`16:148`).
- [ ] لا PII في logs أو responses غير المصرح بها، ولا كشف لوجود حساب/سجل أجنبي (`16:148`, `09:35`).
- [ ] كل SECURITY DEFINER اجتازت مراجعة owner/search_path/EXECUTE privileges وnegative tests.
- [ ] الدفع/الإصدار/الاعتماد اجتازت التزامن وidempotency ومنع الأثر المكرر.
- [ ] الحضور والتقييم والتدقيق append-only بعد الاعتماد، والتصحيح مرتبط بالأصل.
- [ ] Storage private، signed URLs قصيرة العمر، ولا وصول أجنبي.
- [ ] القرارات المفتوحة أعلاه إما اعتمدها المالك وسجلت في سجل القرارات بواسطة المالك المختص، أو بقيت الوظيفة التابعة لها مغلقة.
- [ ] تقرير QA/Backend يرفق أوامر التشغيل الفعلية والنتائج؛ لا تقبل ادعاءات اختبار بلا تنفيذ (`16:22,395-405`).

## 7. مراجع المصدر

- `16-agent-work-orders.md:13-22,58-84,142-150,382-405` — حدود العمل، الملكية، مهمة Security ومعايير DoD.
- `08-security-and-rls.md:3-14,16-45,47-61` — الأصول والتهديدات، مبدأ الرفض الافتراضي، مصفوفة الوصول، قواعد RLS والاختبارات.
- `07-domain-data-model.md:48-80,82-84` — دلالات الكيانات، invariants، PII، المال، الشهادات، والتخزين.
- `09-api-contracts.md:3-35,37-50` — عقود الوظائف، قواعد الخادم، الأخطاء وانتقالات الحالات.
- `13-data-dictionary.md:3-34,36-56` — invariants والفجوات التي يجب إغلاقها في migrations.
- `06-architecture-decisions.md:11-30,32-57` — حالات القرارات، قرارات المالك المالية، الخصوصية والبوابات المفتوحة.
- `database/0001_core_schema.sql:1-403` — SQL starter محل المراجعة؛ خصوصًا تعريفات الجداول والقيود المشار إليها في مصفوفة المخاطر و`370-403` لحالة RLS/grants.

## 8. حالة التحقق في هذا التسليم

- تمت قراءة الملفات المشار إليها أعلاه؛ المراجعة ساكنة ومبنية على الوثائق وSQL starter.
- لم تُشغّل PostgreSQL/Supabase أو اختبارات RLS/RPC؛ لا توجد migrations أو functions ضمن مادة المراجعة الحالية لإثبات سلوكها.
- لم تُنشأ fixtures أو ملفات اختبار تنفيذية؛ حالات الاختبار أعلاه مواصفات قابلة للتنفيذ بعد تسليم Backend.
- لم يتم العمل على الواجهة أو ملفات `web/**` أو `design-preview/**`؛ لذلك لم ينطبق شرط فحص `17-visual-baseline.sha256` الخاص بما بعد عمل الواجهة.
- لم يحدث اتصال خارجي أو نشر أو تعديل لأي ملف خارج `security/initial-security-review.md`.

## RESULT / CHANGES / VALIDATION / BLOCKERS

**RESULT:** أُنجزت مراجعة Security أولية مستقلة، مع 17 خطرًا مصنفًا، سجل قرارات `decision-needed`، مصفوفة اختبارات سماح/منع، ومتطلبات قبول migrations/RLS/RPC/Storage.  
**CHANGES:** أُنشئ هذا الملف فقط: `security/initial-security-review.md`. لا تعديل لـSQL أو وثائق 01–16 أو الواجهة.  
**VALIDATION:** تمت مطابقة الاستنتاجات مع مراجع الأسطر في الوثائق وschema؛ لم تُنفذ اختبارات runtime لعدم وجود تنفيذ RLS/RPC ضمن النطاق. لم يُشغّل baseline لأن أي عمل على الواجهة لم يحدث.  
**BLOCKERS:** يلزم تسليم Backend لمهاجرات وسياسات وgrants وRPC وStorage الفعلية كي تتحول مواصفات الاختبار إلى إثبات تنفيذي. قرارات الخصوصية والمفاتيح وguardian verification وpublic certificate projection وStorage/Auth/rate limits تبقى `decision-needed` كما هو مفصل أعلاه.
