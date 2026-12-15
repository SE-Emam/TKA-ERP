# 13 — قاموس البيانات (نسخة تصميمية)

الأسماء أدناه أسماء منطقية؛ SQL starter هو مرجع أولي لمجموعة الأعمدة لا عقد نهائي. `auth.users` يديرها Supabase ولا تكرر بيانات الاعتماد في الجداول التطبيقية. الجداول الحساسة لا تكشف عبر Data API. أي migration يجب أن تحافظ على invariants أدناه.

| الكيان / الجدول | الغرض والمالك | أهم الحقول | invariants والوصول |
|---|---|---|---|
| `profiles` | ملف عرض؛ المستخدم/الإدارة | id, display_name, locale, timestamps | `id=auth.uid()` للذات؛ لا PII قانونية |
| `account_states` | حالة الوصول؛ إدارة موثوقة | user_id, status, changed_by, reason_code, changed_at | تاريخ append-only؛ حالة فعالة واحدة؛ server-only write |
| `user_roles` | أدوار النظام | user_id, role, grant/revoke | العميل لا يكتب؛ المدير/Bootstrap موثوق |
| `supervisor_grants` | صلاحية ونطاق مشرف | permission_key, scope_type/id, granted/revoked | grant فعالة فقط؛ كل فعل يعيد التحقق |
| `student_private_data` | PII الطالب | ciphertext للرقم/العنوان/الهاتف/الميلاد، lookup HMAC | لا direct grants؛ مفاتيح خارج DB؛ الوصول عبر خدمة موثوقة |
| `student_blocks` | حظر التسجيل | HMAC, reason_code, blocked/lifted actor/time | المدير فقط؛ لا كشف وجود/سبب لطالب أو جمهور |
| `programs/courses` | كتالوج | slug, title, mode, publish, age rules | لا نشر ببيانات placeholder؛ تحقق العمر server-side |
| `contact_requests` | طلب تواصل أولي من ولي أمر (بدون حساب) | guardian name, phone, programme, locale, consent, status | إدخال عام بدون قراءة؛ المدير أو `admissions.review` فقط يقرأ؛ لا رقم قومي ولا بيانات طالب؛ لا حذف |
| `admissions` | طلب طالب أو مدرب | kind, applicant, course, status, reviewer/time, reason code, encrypted applicant data | transitions فقط؛ token التصحيح hashed؛ لا role grant؛ لا تخزن تفاصيل الطلب كنص مكشوف |
| `trainer_applications` | بيانات طلب المدرب | admission id, encrypted name/contact/experience, private object keys | بيانات خاصة؛ فصل الطلب عن دور trainer |
| `enrollments` | علاقة الطالب بالكورس وحالتها | student/course/admission/status | تسجيل نشط واحد للطالب والكورس؛ التاريخ لا يحذف |
| `groups` | مجموعة تعليم | course, code, level, lesson count/minutes, status | code فريد؛ لا مجموعة لكورس آخر عند التسكين |
| `waitlist_requests` | قائمة انتظار/حجوزات | enrollment, status, private note, cancelled/placed actor/time | لا تعرض الملاحظة للطالب/المدرب؛ الإلغاء لا يحذف الطلب |
| `group_memberships` | تاريخ التسكين/النقل | group, enrollment, start/end, assigned_by | عضوية فعالة واحدة لكل enrollment؛ نقل دون حذف |
| `trainer_assignments` | إسناد مدرب لمجموعة/مادة | group, trainer, subject, start/end | المدرب لا يتجاوز الإسناد؛ عدة إسنادات مسموحة |
| `guardian_links` | ربط موثق | guardian, student, verified_by/time, revoked | ولي الأمر النشط مرتبط بطالب واحد؛ تحقق إداري |
| `lessons` | المحاضرة ورابط الوصول | group, assignment, times, URL, state | الرابط لا يظهر إلا عبر access function؛ HTTPS/m host allowlist |
| `attendance_records` | حالة حضور معتمدة | lesson, student, status, submitter/time, approver/time | صف واحد للطالب والمحاضرة؛ تعديل قبل الاعتماد فقط؛ مقفل بعد الاعتماد؛ لا حذف |
| `assessments` | محاولات التقييم | enrollment, trainer, score, components/version, final, approver/time | كل إعادة تقييم صف جديد؛ النجاح >=75؛ الاعتماد انتقال واحد لا يُعاد |
| `assessment_letters` | خطاب كل تقييم نهائي | assessment, student, object key, channel, sender/status | لا استبدال؛ private document؛ ولي الأمر المرتبط فقط |
| `subscriptions` | اتفاق الرسوم | enrollment, amount_minor, currency, period, start/end, actor | المشرف/المدير يدخل قيمة كل تسجيل وفق الكورس والفترة؛ currency من EGP/SAR/AED؛ لا ينشئ استحقاقات بنفسه |
| `dues` | استحقاق يدوي صريح | subscription, due_on, amount_minor, currency, actor | ينشئه المشرف/المدير يدوياً من اشتراك قائم؛ لا توليد آلي؛ العملة والقيمة تطابق شروط الاشتراك |
| `payments` | سداد ناجح فقط | due, full amount, method, paid_at, collector, idempotency | واحد لكل due؛ مساواة amount/currency؛ لا rejected rows |
| `financial_holds` | حجب وصول مالي ورفعه | enrollment, reason, setter/time, lifter/time | سجل نشط واحد؛ رفع يدوي؛ لا يراه المدرب |
| `certificates` | سجل إصدار أكاديمي | student/course/enrollment, qualifying assessment, number/date, grade, external status | unique student+course؛ assessment eligibility؛ لا delete من UI |
| `notifications` | صندوق وارد داخل التطبيق | recipient, type, safe payload, delivery state | مستلم مخول؛ لا أسرار أو PII زائدة |
| `notification_outbox` | إرسال خارجي قابل لإعادة المحاولة | recipient, template, channel, idempotency, attempts | worker موثوق؛ retries محدودة؛ حالة المجال مستقلة |
| `audit_events` | أحداث إدارية نشطة | actor, action, subject, time, minimal metadata | append-only؛ سنة حسب D-21؛ لا before/after |
| `audit_archive` | أرشيف اختياري | event snapshot, archived_by/time | مدير أو grant محدد؛ سنة أو حذف نهائي وفق D-21 |

## قيم المجال القياسية

- Admission: `pending`, `approved`, `rejected`, `withdrawn`.
- Enrollment: `pending`, `active`, `completed`, `withdrawn`, `suspended`.
- Lesson: `scheduled`, `live`, `ended`, `cancelled`.
- Attendance: `present`, `absent`, `excused`.
- Locale: لا توجد قيمة افتراضية مسجلة و`NULL` يعني «لم يُحدد»؛ لا يُثبت `ar` قبل اعتماد لغة الإطلاق واتجاهها.
- Subscription period: `monthly`, `quarterly`, `semiannual`, `annual`.
- Payment method: `instapay`, `wallet`, `bank_transfer`, `branch_cash`.
- External issue: `pending`, `sent`, `confirmed`, `failed`; لا يعني `sent` أن الوثيقة تأكدت في السجل الصادر.

## فجوات schema التي يجب حلها عند إنتاج migrations

1. تمثيل علاقة group/course/level مع سياسة فصل الطالب وإعادة القيد، وربط التقييم النهائي بالمستوى/البرنامج لا بالكورس فقط عند الحاجة.
2. تعريف components schema/version للدرجات التي زودت بها الإدارة؛ لا يستخدم JSON بلا validation contract في التنفيذ.
3. تخزين حالة التفعيل/تقدم Free Course، المحتوى والاختبارات ليس ممثلًا كاملًا في core starter.
4. تفاصيل revisions للطلب والتصحيح الآمن، دعوات الموظفين والرموز، جلسات/أوقات المدرب، توصية الفصل والاجتماع الإداري.
5. ترحيل مفاتيح HMAC وتدويرها؛ التعامل مع ciphertext وحساب العمر من تاريخ مرجعي/منطقة زمنية.
6. إكمال القيود المركبة في PostgreSQL: التحقق من أن عضوية enrollment ومجموعة الكورس متطابقان، وأن lesson.assignment ينتمي للمجموعة، وأن assessment trainer مسند، وأن student في المجموعة. تفرض عبر composite FKs أو trigger/RPC موثوقة واختبارات.
7. إنشاء views آمنة وإلغاء صلاحيات الجداول الأصلية؛ `RLS enabled` وحده ليس كل إعداد privilege مطلوب.

هذه فجوات تنفيذية مسجلة وليست موافقة على ترك حماية ناقصة؛ يمنع إطلاق migration/domain feature قبل إغلاقها واختبارها.
