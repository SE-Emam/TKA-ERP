# 09 — عقود API/الخدمات الأولية

العقود منطقية وليست اعتمادًا لعنوان endpoint بعينه. المسارات العامة لا تتصل بـGoogle مباشرة. كل mutation حساس يعيد `request_id` ويكتب audit event مناسبًا. لا ترسل الخدمة PII غير لازمة في الأخطاء.

## واجهات عامة

### `POST /functions/v1/admissions`

طلب تسجيل طالب؛ المدخل المقترح: `course_id`, بيانات الطالب المطلوبة، وسيلة الاتصال. لا يقبل role أو status من العميل. تحقق server-side من الكورس المنشور، العمر عند توفر السياسة، منع التكرار، والحظر. الرقم القومي يرسل عبر HTTPS ويعالج داخل حد موثوق فقط. الاستجابة `202` بحالة انتظار/استلام، دون كشف وجود حساب سابق. الإشعار قناة منفصلة.

### `POST /functions/v1/certificate-lookup`

طلب: `{ "type": "certificate_number" | "national_id", "value": "..." }`. استجابة مختصرة: قائمة `{student_name, course_name, certificate_number, issued_at, document_url}`. لا profile ولا رقم قومي كامل. `document_url` رابط عام مقصود للنشر أو signed URL قصير العمر. Rate limit؛ لا تخزن قيمة الطلب في logs. قبل الإطلاق يجب اعتماد HMAC، عتبات المعدل، وآلية منع enumeration.

## واجهات موثوقة للمستخدم المسجل

| العملية | المدخلات | قواعد الخادم |
|---|---|---|
| `review-admission` | admission id, decision, reason code | admin أو grant مراجعة؛ تسجيل actor/time؛ الرفض لا يحذف الهوية |
| `place-enrollment` | enrollment id, group id | الكورس مطابق؛ grant تسكين؛ إنشاء عضوية تاريخية |
| `record-attendance` | lesson id, entries[] | trainer assignment فعّال؛ حالة واحدة/طالب؛ لا حضور آلي من Microsoft Teams |
| `submit-final-assessment` | enrollment, score, components/version | trainer assignment؛ score ضمن المجال؛ append-only؛ النجاح عند 75% |
| `record-payment` | due id, amount_minor, currency, method, paid_at | grant مالي؛ قيمة كاملة مطابقة؛ due غير مدفوع؛ transaction + idempotency؛ لا يحفظ محاولات الرفض |
| `issue-certificates` | course, level, student/group, grade, issue date | مدير أو grant إصدار؛ أهلية نهائية؛ تخطي الموجود وإكمال البقية؛ idempotency؛ adapter خارجي بعد اعتماده |
| `link-guardian` | guardian user, student id, verification reference | إجراء إداري بعد التحقق؛ طالب واحد؛ audit؛ لا self-service نافذ |
| `send-assessment-letter` | assessment id, channel | مشرف/مدير؛ بعد التقييم؛ لا يستبدل خطابًا سابقًا؛ سجل التسليم منفصل |
| `set-financial-hold` | enrollment id, action, reason code | مشرف/مدير مخول؛ لا يرى المدرب السبب؛ رفع الحجب فعل صريح ومدقق |
| `create-due` | subscription id, due date, amount, currency | ينفذه supervisor أو admin يدوياً من اشتراك قائم؛ لا due بلا subscription ولا توليد آلي/دوري في V1؛ العملة EGP/SAR/AED وتطابق الاشتراك؛ المبلغ يدخل لكل حالة حسب الكورس والفترة |
| `get-lesson-access` | lesson id | يتحقق من الطالب، العضوية، رابط live، الأهلية المالية؛ لا يعيد سبب الحجب |
| `submit-trainer-application` | بيانات الطلب/الوثائق | ينشئ طلبًا فقط؛ لا يمنح دور trainer؛ إدخال المشرف نيابةً عنه يسجل الفاعل |
| `archive-audit-event` | event id, archive/delete choice | المدير فقط؛ تأكيد صريح؛ يطبق retention D-21؛ لا يمكن لمن نفذ الحدث محوه بنفسه |

## أخطاء موحدة

`400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 NOT_AUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT`, `422 BUSINESS_RULE_VIOLATION`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`. لا يتضمن الخطأ رقمًا قوميًا أو مبلغًا أو هوية سجل أجنبي. الواجهة تعرض رسالة مناسبة مع `request_id` عند الحاجة.

## التكاملات الخارجية

- **Supabase Auth:** لا يمكن تفعيل الإنتاج حتى اعتماد إعدادات redirect, email confirmation, recovery, rate limits وSMTP.
- **Google Sheets/Apps Script:** adapter server-side بعقد schema versioned، توقيع/سر مشترك مخزن server-only، timeout، retry محدود وidempotency/reconciliation. لا يفترض endpoint صالحًا قبل استلام الشيتين وفحص السكريبت.
- **Email/WhatsApp:** interface provider-neutral؛ outbox داخلي، retries محدودة، حالات `queued/sent/failed` لا تغير حالة طلب القبول أو الدفع. اعتماد المزود وموافقة الرسائل خارج نطاق الكود حتى إقرارها.
- **Microsoft Teams:** URL يضافه المدرب، يتحقق التطبيق من HTTPS/المضيف المسموح؛ لا تعتبر بيانات الانضمام إثبات حضور.

## انتقالات الحالات المرجعية

- **Admission:** `pending → approved | rejected | withdrawn`; لا انتقال من نهائي إلى pending. التصحيح ينشئ revision/إعادة تقديم مرتبطة، لا يمحو قرار المراجعة.
- **Enrollment:** `pending → active → completed | withdrawn | suspended`; الاستئناف من `suspended` يتطلب إجراء مخول. إكمال المسار لا يعاد فتحه بتعديل صف.
- **Lesson:** `scheduled → live → ended` أو `scheduled/live → cancelled`; لا يعيد رابط منتهي تفعيل نفسه دون حدث/تحديث معتمد.
- **Payment:** لا توجد حالة failed مسجلة. يوجد `due` غير مسدد أو صف `payment` ناجح؛ عملية غير صحيحة تعيد خطأ دون كتابة قيد دفع.
- **External issuance:** `pending → sent → confirmed` أو `failed`; retries لا تتم إلا بمفتاح idempotency وتسوية مع المصدر الخارجي.
