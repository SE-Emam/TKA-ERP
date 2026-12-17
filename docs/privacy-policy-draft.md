# سياسة الخصوصية — مسودة للمراجعة والاعتماد

**الحالة:** مسودة. لم تُنشر ولم تُربط بأي صفحة. كل عبارة فيها مأخوذة من سلوك النظام
كما هو في الشجرة عند `0de9ab2`، مع الإشارة إلى الملف الذي يثبتها. البنود التي تحتاج
قرارًا من المالك معلّمة **قرار**، ولم أخترع لها قيمة.

الصفحة الحالية (`src/app/publicPages.tsx:2474-2505`) فقرة واحدة تقول إنه لا تُشارك
أي بيانات مع أي جهة خارجية دون تفويض صريح. هذه العبارة غير دقيقة: النظام يعتمد على
مزوّدي خدمة (القسم 4). المسودة أدناه تستبدلها بوصف مطابق لما يجري فعلًا.

## قرارات مطلوبة قبل النشر

1. الاسم القانوني للكيان وعنوانه والبريد الرسمي لطلبات الخصوصية (القسم 1).
2. مدد الاحتفاظ النهائية (القسم 5).
3. مدة الرد على طلبات أصحاب البيانات، ومن يحق له تقديمها (القسم 6).
4. هل يبقى رابط ملف الشهادة داخل نتيجة التحقق العام (القسم 3).
5. هل تحل هذه الصفحة محل النص الحالي في `PrivacyPage`، وبأي لغتين تُنشر.

---

## 1. من نحن

أكاديمية TKA Egypt. **قرار:** الاسم القانوني الكامل للكيان، وعنوانه المسجل، والبريد
الرسمي لطلبات الخصوصية. الصفحة اليوم لا تذكر أيًّا منها، ولا يجوز نشر السياسة قبل
تحديدها.

## 2. ما نجمعه ولماذا

| الحالة | ما يُجمع | لماذا |
|---|---|---|
| زائر يطلب مكالمة | الاسم، رقم الهاتف، البرنامج المهتم به، اللغة، إقرار الموافقة | ليعرف الفريق بمن يتصل وبأي برنامج (`public.contact_requests`) |
| متقدم للقبول | اسم الطالب، تاريخ الميلاد، الدولة، هاتف ولي الأمر، واتساب، البريد، العنوان، الرقم القومي، البرنامج | دراسة الطلب والتسجيل (`admissions` و`student_private_data`) |
| طالب مسجّل | التسجيل، المجموعة، الحضور، التقييمات والخطابات | تشغيل البرنامج وتقارير ولي الأمر |
| ولي أمر | صلة القرابة بالطالب، من وثّقها ومتى، وحالة الإلغاء | تحديد من يحق له رؤية بيانات الطالب (`public.guardian_links`) |
| حساب مستخدم | الاسم المعروض، الدور، وسجل الدخول | الدخول والصلاحيات (`profiles` و`user_roles`) |
| زائر يتحقق من شهادة | رقم الشهادة أو الرقم القومي | التحقق العام من صحة الشهادة |

لا نجمع بيانات دفع على الموقع، ولا نستخدم أدوات تحليل أو تتبّع إعلاني: لا يوجد في
الشيفرة أي `gtag` أو `analytics` أو `pixel` أو ما يشبهها.

## 3. كيف نحميها

هذه ليست وعودًا، بل سلوك موجود في الشجرة:

- **عزل على مستوى الصفوف (RLS)** مفعّل على جداول البيانات كلها، ولكل دور سياسات
  قراءة وكتابة مستقلة (`supabase/migrations/20261105000000_rls_read_policies.sql`
  و`20261106000000_rls_write_policies.sql`).
- **الرقم القومي لا يُخزَّن كنص.** يُشفَّر بـAES-256-GCM، ويُفهرَس بـHMAC-SHA256
  بمفتاح منفصل، والمفتاحان في بيئة الدوال فقط، لا في المتصفح ولا في المستودع
  (`docs/key-rotation-national-id.md`). لا يصل الرقم القومي إلى أي واجهة عامة.
- **سحب الصلاحية يُحترم فورًا.** الدور والرابط يُلغيان بـ`revoked_at`، والسياسات
  تقرأ الحالة الحالية فقط.
- **تحديد معدل** على التحقق من الشهادات وعلى استمارة طلب المكالمة، لمنع التخمين
  والاستنزاف (`20261226000000_certificate_lookup_throttle.sql`،
  `20261228000000_contact_request_intake_guard.sql`).
- **سجل تدقيق** للعمليات الحساسة: تغيير الأدوار، منح التفويضات، اعتماد الحضور
  (`20261224000000_privileged_action_audit.sql`).
- **التحقق من الشهادة عام بالتصميم.** يعيد رقم الشهادة واسم الطالب واسم البرنامج
  وتاريخ الإصدار ورابط ملف الشهادة، ولا يعيد الرقم القومي ولا بيانات الاتصال
  (`20261227000000_national_id_trusted_path.sql:92-98`). و**قرار:** هل يبقى رابط
  ملف الشهادة ضمن نتيجة التحقق العام، أم يُحجب ويُسلَّم لصاحب الشهادة وحده.

## 4. من يعالج البيانات

نستخدم مزوّدي خدمة، وهم يعالجون البيانات بالنيابة عنا ولا يملكون حق استخدامها
لأغراضهم:

| المزوّد | ما يعالجه |
|---|---|
| Supabase | قاعدة البيانات، المصادقة، والدوال الخلفية |
| Vercel | استضافة الموقع وتسليمه |
| خدمة إصدار الشهادات (Google Apps Script) | إنشاء ملف الشهادة عند الإصدار |
| Gmail | إرسال بريد المعاملة (الشهادات والتنبيهات) |

إشعار طلب المكالمة لا يحمل أي بيانات شخصية: الحمولة تحتوي معرّف الطلب والبرنامج
واللغة والوقت فقط، عمدًا، ليبقى اسم ولي الأمر ورقمه داخل قاعدة البيانات وحدها
(`supabase/functions/contact-request/notify.ts:1-25`).

لا نبيع البيانات، ولا نشاركها مع أي جهة أخرى، ولا نستخدمها في تسويق لجهة ثالثة.
نفصح عنها فقط إذا طُلب منا قانونًا، وبالحد الذي يطلبه الطلب.

## 5. مدة الاحتفاظ

**قرار:** المدد النهائية. المقترح، المتفق مع مسودة الاحتفاظ الموجودة:

- طلب مكالمة لم يُعالج خلال 30 يومًا: يُغلق أو يُتصل به.
- طلب مكالمة مغلق: يُحذف بعد 90 يومًا من إغلاقه (`docs/contact-request-retention.md`).
- بيانات الطالب والمتقدم: مدة الدراسة + المدة التي يفرضها الالتزام المحاسبي.
- سجلات التدقيق: لا تُحذف، لأنها سجل رقابة.

## 6. حقوق صاحب البيانات

عبر قناة طلب المكالمة أو البريد الرسمي: معرفة ما نحتفظ به، وتصحيحه، وطلب حذفه.
الحذف لا يشمل ما يفرض النظام الاحتفاظ به (السجلات المالية وسجل التدقيق)، ويُبلَّغ
صاحب الطلب بذلك صراحة.

**قرار:** مدة الرد، وهل تُقبل الطلبات من غير ولي الأمر المسجل.

## 7. الأطفال

بيانات الطالب يقدمها ولي أمره عند القبول، وحساب الطالب يُدار من الأكاديمية. لا
يُنشئ الطفل حسابًا بنفسه، ورابط ولي الأمر هو ما يحدد من يرى بيانات الطالب.

## 8. الكوكيز والتخزين المحلي

لا كوكيز تتبّع ولا إعلانات. يُستخدم التخزين المحلي لحفظ جلسة الدخول وحدها، وتنتهي
بانتهاء الجلسة أو بتسجيل الخروج.

## 9. التغييرات

عند تغيير هذه السياسة يُحدَّث تاريخها في أعلى الصفحة. التغيير الجوهري يُعلن في
الصفحة نفسها قبل سريانه.

---

# Privacy Policy — draft for review and approval

**Status:** draft. Not published and not linked from any page. Every statement
below describes what the system actually does at `0de9ab2`, with the file that
shows it. Items needing the owner's decision are marked **decision** and were
not invented.

## 1. Who we are

TKA Egypt academy. **decision:** the full legal entity name, its registered
address, and the official address for privacy requests. The current page names
none of them, and the policy should not be published before they exist.

## 2. What we collect and why

| Situation | What is collected | Why |
|---|---|---|
| A visitor asks for a call | Name, phone, programme of interest, language, consent | So staff know who to call and about what (`public.contact_requests`) |
| An applicant | Student name, date of birth, country, guardian phone, WhatsApp, email, address, national ID, programme | To review and register (`admissions`, `student_private_data`) |
| An enrolled student | Enrollment, group, attendance, assessments, letters | To run the programme and report to the guardian |
| A guardian | The link to the student, who verified it and when, and whether it was revoked | To decide who may see a student's data (`public.guardian_links`) |
| An account holder | Display name, role, sign-in record | Sign-in and permissions (`profiles`, `user_roles`) |
| A visitor verifying a certificate | Certificate serial or national ID | Public verification that a certificate is genuine |

We collect no payment data on the site and run no analytics or advertising
tracking: the source contains no `gtag`, `analytics`, pixel or equivalent.

## 3. How we protect it

- Row level security is on for every data table, with separate read and write
  policies per role.
- The national ID is never stored as text: AES-256-GCM for the value and a
  separate HMAC-SHA256 lookup index, both keys only in the edge function
  environment, never in the browser or the repository.
- Revoking a role or a guardian link takes effect immediately: policies read the
  current state only.
- Rate limits guard the certificate lookup and the contact form.
- Sensitive actions are written to an audit log.
- Certificate verification is public by design. It returns the certificate
  number, the student name, the programme name, the issue date and a link to the
  certificate file, and never the national ID or contact details. **decision:**
  whether that file link belongs in a public verification result, or should be
  withheld and given to the certificate holder only.

## 4. Who processes the data

Supabase (database, authentication, edge functions), Vercel (hosting), the
certificate issuing service (Google Apps Script) and Gmail (transactional
email). The contact-request notification carries no personal data by design:
request id, programme, language and time only.

We do not sell data, share it for anyone else's marketing, or disclose it except
where the law requires it, and then only as far as the request requires.

## 5. How long we keep it

**decision:** the final periods. The proposal: an unhandled contact request is
closed or answered within 30 days; a closed one is deleted 90 days after
closing; student data is kept for the study period plus the accounting period;
audit records are never deleted.

## 6. Your rights

Through the call-request channel or the official address: know what we hold,
correct it, ask for it to be deleted. Deletion does not cover records the law
requires us to keep, and the person asking is told so plainly.

**decision:** the response period, and whether requests are accepted from
someone other than the registered guardian.

## 7. Children

A student's data is supplied by their guardian at admission, and the student
account is administered by the academy. The guardian link decides who may see a
student's data.

## 8. Cookies and local storage

No tracking or advertising cookies. Local storage holds the sign-in session
only, and it ends with the session or with signing out.

## 9. Changes

The date at the top of the page changes with the policy. A material change is
announced on the page before it takes effect.
