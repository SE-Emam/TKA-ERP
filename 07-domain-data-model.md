# 07 — نموذج المجال والبيانات

## حدود النموذج

النموذج يفصل هوية المستخدم عن طلب القبول وعن الالتحاق الفعلي، ويحافظ على تاريخ المجموعة والمالية دون حذف سجلات معتمدة. ملف `database/0001_core_schema.sql` مسودة PostgreSQL أولية لتوضيح التوجه، وليست migration جاهزة للإنتاج؛ خصوصًا يلزم استكمال سياسات RLS واختبارات Supabase المحلية.

## نطاقات المجال

| النطاق | مسؤولية |
|---|---|
| Identity & access | الملف، الأدوار، grants ونطاقات المشرف |
| Catalog | البرامج والكورسات وسياسة العمر والتفعيل |
| Admissions | طلبات الطالب/المدرب، المراجعة، التصحيح |
| Academic | المجموعات والإسناد والعضوية والمحاضرات والحضور والتقييم |
| Finance | الاشتراك والاستحقاق والسداد والحجب |
| Certificates | سجل الشهادات الإدارية وإشارات التكامل الخارجي |
| Communications | إشعارات التطبيق ومحاولات التسليم |
| Governance | التدقيق والحظر وسياسات الاحتفاظ |

## مخطط العلاقات

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ USER_ROLES : assigned
  AUTH_USERS ||--o{ SUPERVISOR_GRANTS : receives
  PROGRAMS ||--o{ COURSES : contains
  AUTH_USERS ||--o{ ADMISSIONS : submits
  COURSES ||--o{ ADMISSIONS : requested
  AUTH_USERS ||--o{ ENROLLMENTS : owns
  COURSES ||--o{ ENROLLMENTS : for
  GROUPS ||--o{ GROUP_MEMBERSHIPS : includes
  ENROLLMENTS ||--o{ GROUP_MEMBERSHIPS : placed
  GROUPS ||--o{ TRAINER_ASSIGNMENTS : staffed
  AUTH_USERS ||--o{ TRAINER_ASSIGNMENTS : trainer
  GROUPS ||--o{ LESSONS : schedules
  LESSONS ||--o{ ATTENDANCE_RECORDS : records
  AUTH_USERS ||--o{ ATTENDANCE_RECORDS : student
  ENROLLMENTS ||--o{ ASSESSMENTS : assessed
  ENROLLMENTS ||--o{ SUBSCRIPTIONS : billed
  SUBSCRIPTIONS ||--o{ DUES : creates
  DUES ||--o| PAYMENTS : settled_by
  ENROLLMENTS ||--o{ CERTIFICATES : earns
  AUTH_USERS ||--o{ NOTIFICATIONS : receives
  AUTH_USERS ||--o{ AUDIT_EVENTS : performs
```

## قواعد البيانات الرئيسية

- **profiles:** بيانات عرض غير حساسة. بيانات التسجيل الحساسة في مخزن محدود منفصل؛ لا ترجع للمدرب.
- **user_roles:** role واحد أو أكثر من مصدر موثوق؛ لا يسمح للمستخدم بتحديث الصف.
- **supervisor_grants:** صلاحية + نطاق اختياري (مثل مجموعة/تسجيل) + مانح + وقت انتهاء/سحب. لا يمنح role `supervisor` الوصول تلقائيًا.
- **courses:** نوع `approval_required/free`، حالة النشر، سياسة عمر nullable، مصدر تفعيل المحتوى. لا تنشر كورسات دون محتوى معتمد.
- **admissions:** طالب/مدرب، الحالة والتاريخ والفاعل وسبب رفض من تصنيف آمن. بيانات النموذج الحساسة تشفر في حد موثوق؛ لا يخزن رابط التصحيح أو الرمز الخام في السجل.
- **student_private_data:** جدول PII منفصل لا يمنح له وصول Supabase Data API للمستخدمين. يتلقى ciphertext وHMAC من خدمة تشفير موثوقة فقط؛ كلمة `ciphertext` في schema لا تعني أن التطبيق نفذ تشفيرًا.
- **enrollments:** يمثل دورة الطالب في كورس وحالتها. قيد جزئي يمنع أكثر من تسجيل نشط للطالب والكورس.
- **groups/group_memberships:** المجموعة مرتبطة بكورس؛ العضوية تاريخية مع `started_at/ended_at`. كود المجموعة فريد.
- **waitlist_requests:** طلب انتظار غير مسكن؛ الإلغاء يسجل actor/time وملاحظة إدارية مرئية للمشرف/المدير فقط؛ عند التسكين يحفظ الربط التاريخي.
- **trainer_assignments:** إسناد المدرب لمجموعة ومادة/تخصص؛ يحدد نطاق القراءة والكتابة التعليمية.
- **lessons/attendance_records:** محاضرات المجموعة؛ حالة حضور واحدة من `present/absent/excused` لكل طالب/محاضرة. سجل الاعتماد لا يمحى.
- **assessments:** محاولات تقييم منفصلة. التقييم النهائي المعتمد immutable؛ الاجتياز عند 75% أو أعلى. إعادة التقييم صف جديد.
- **subscriptions/dues/payments:** ينشئ المشرف أو المدير الاشتراك ويدخل القيمة لكل تسجيل/كورس بحسب الفترة. العملات المسموحة EGP/SAR/AED فقط. ينشئ المشرف أو المدير كل due يدوياً من اشتراك قائم؛ لا cron أو توليد دوري آلي في V1. المبلغ عدد صحيح بوحدة العملة الصغرى والعملة متطابقة عبر الاشتراك والاستحقاق والسداد؛ الدفع الكامل فقط. لا يوجد سجل لمحاولة دفع مرفوضة. منع دفعين للاستحقاق نفسه.
- **certificates:** لا يصدر إلا بعد تقييم نهائي ناجح. منع التكرار بمفتاح الطالب + الكورس كما حدد المالك؛ كل سجل يشير إلى assessment المؤهل؛ تكامل Google في adapter منفصل.
- **guardian_links:** علاقة مؤكدة لطالب واحد فقط لكل حساب ولي أمر. وصول القراءة يقتصر على projection محدد؛ لا عضويات مجموعات أو محاضرات.
- **notifications:** حالة الإرسال منفصلة عن حالة التسجيل/السداد. لا تحتوي الرقم القومي أو مبالغ حساسة في push/email عامة.
- **outbox/provider_deliveries:** طابور إرسال وتاريخ محاولات منفصلان عن حالة العمل؛ لكل رسالة مفتاح idempotency وعدد retries وحد أقصى.
- **holds/blocks:** قرار حجب/رفع إداري منفصل عن نتيجة الدفع؛ سجل الفاعل والسبب الداخلي ووقت التغيير، ولا يعرض السبب للمدرب.
- **assessment_letters:** كل تقييم نهائي ينتج خطابًا جديدًا مرتبطًا به؛ لا يستبدل الخطابات السابقة، والملف متاح لولي الأمر المرتبط فقط عبر رابط مؤقت.
- **moderation_cases:** توصية المدرب، جلسة الإدارة، قرار الفصل/إعادة القيد، دون حذف تاريخ التسجيلات.
- **audit_events:** فاعل، نوع الإجراء، وقت UTC، موضوع مرتبط؛ لا before/after ولا أسرار. سياسة الاحتفاظ وفق القرار D-21.

## مفاتيح البيانات والقيود

- كل الجداول تستخدم UUID داخليًا، وتواريخ `timestamptz`.
- لا يستخدم الرقم القومي كمفتاح قاعدة علني أو URL. يدعم تخزينًا مشفرًا ومؤشر HMAC حتميًا مع تدوير مفاتيح مدروس.
- جميع المبالغ integer minor units مع currency code مقيد بـEGP أو SAR أو AED.
- كل حالة ذات أثر تاريخي تسجل انتقالات/صفوفًا جديدة، لا hard delete اعتياديًا.
- الاستحقاق الواحد له payment ناجح واحد بحد أقصى؛ لا يسجل رفض محاولة الدفع. رفع الحجب ليس trigger تلقائيًا عند إنشاء payment.
- اعتماد الحضور/التقييم يقفل الكتابة المعتادة؛ تصحيح معتمد يسجل كحدث إضافي ويرتبط بالسجل الأصلي.
- ملفات PDF/الخطابات في bucket خاص مع signed URLs قصيرة العمر، بعد اعتماد التخزين. الشهادات العامة تستخدم وثيقة مقصودة للنشر فقط.

## مراجعة مطلوبة قبل تحويل المسودة إلى migrations

مراجعة DBA/أمن لتصميم تشفير الرقم القومي، قيود uniqueness الجزئية، الوظائف التي تستخدم `SECURITY DEFINER` إن وجدت، RLS لكل جدول، grants وواجهات public. تشغّل migrations على Supabase محلي نظيف مع اختبارات anon/owner/foreign owner/all roles.
