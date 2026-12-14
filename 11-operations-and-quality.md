# 11 — التشغيل والجودة والتسليم المستمر

## البيئات

`local → preview → production`. لكل بيئة Supabase project ومفاتيح وredirects منفصلة؛ لا تنسخ بيانات إنتاج إلى preview. أسرار server-side في secret manager/Cloudflare أو Supabase المناسبة، ولا يوضع service role key في متغيرات Vite العامة.

## CI المطلوب

1. تثبيت reproducible باستخدام lockfile.
2. format/lint/typecheck/unit tests.
3. تطبيق migrations على Supabase محلي نظيف وتشغيل RLS/integration tests.
4. secret/dependency scan وSAST أساسي.
5. production build، فحص حجم bundle، واختبار deep links.
6. Preview deployment بعد نجاح CI فقط؛ production عبر موافقة يدوية ومراجعة release checklist.

## سجلات ومراقبة

- request/correlation ID، latency، error class، provider delivery status؛ تجنب البريد والهاتف والرقم القومي والروابط السرية.
- تنبيهات على فشل auth/email، ارتفاع 4xx/5xx، استنفاد rate limits، فشل outbox، وتباين حالة تكامل الشهادة.
- لا تسجل query/body الخام لعمليات التسجيل أو البحث العام.
- access logs للتكاملات محدودة، مع تدوير وحفظ وفق retention معتمد.

## النسخ والاستعادة

- اعتماد RPO/RTO مع مالك العمل قبل الإنتاج.
- نسخ PostgreSQL وفق إمكانات الخطة المعتمدة؛ تشفير النسخ وضبط الوصول وموقع التخزين.
- اختبار استعادة دوري إلى بيئة معزولة، والتحقق من RLS والمرفقات/روابط الوثائق.
- لا تعتبر نسخة قاعدة البيانات كافية إذا كانت وثائق الشهادات في Google Drive؛ توثق ملكية ومصدر كل أصل.

## جودة وتجربة

- وحدات: قواعد المجال والانتقالات ومنع التكرار.
- تكامل: Auth/RLS/RPC/migrations وoutbox.
- E2E: التسجيل، القبول، التسكين، الحضور، التقييم، ولي الأمر، الدفع، الشهادة.
- سلبية أمنية لكل مورد: مستخدم أجنبي، دور غير مناسب، grant مسحوب، طلب متكرر.
- WCAG 2.2 AA، RTL، لوحة مفاتيح، قارئ شاشة، هاتف/لوحي/سطح مكتب.
- اختبار Microsoft Teams embed وخارجي على الأجهزة المستهدفة؛ إذا فشل embed يستخدم الرابط الخارجي.
- اختبارات التحميل بعد تحديد حجم المستخدمين وSLO؛ لا أرقام أهداف مفترضة.

## الإصدارات والتراجع

- migrations additive أولًا؛ حذف الأعمدة/البيانات فقط بعد نافذة توافق وموافقة.
- feature flags للتكاملات غير المستقرة، وتكون مغلقة افتراضيًا.
- release note يذكر schema/API changes والميزات المفعلة والمخاطر.
- rollback لا يعيد كتابة سجلات التقييم/الدفع؛ يتبع خطة تصحيحية أو forward fix.

## إدارة الأسرار والحوادث

- مالك لكل secret، أقل صلاحية، تدوير عند الاشتباه/الدورية المعتمدة، وتوثيق تاريخ الإلغاء؛ يمنع إرسال السر عبر tickets أو chat.
- مفاتيح تشفير الرقم القومي ومفتاح HMAC منفصلان عن بيانات Supabase؛ احتفظ بنسخ مفاتيح/استعادة آمنة مع اختبار استعادة دون كشفها للمطورين غير المخولين.
- incident runbook: تصنيف، احتواء (سحب key/grant أو تعطيل endpoint)، حفظ أدلة منقحة، تقييم بيانات متأثرة، إخطار المسؤول القانوني/المالك حسب الالتزامات، ثم postmortem.
- فشل متكرر في Google/الرسائل يعطل adapter عبر feature flag ولا يعطل التسجيل المحلي المحفوظ؛ reconciliation يدوي قبل إعادة الإرسال.

## قائمة إصدار تشغيلية

- [ ] تغييرات DB مراجعة وbackup قبل migration؛ migration طبقت بنجاح على Preview.
- [ ] RLS negative suite ناجحة؛ لا وصول افتراضي من anon أو role أجنبي.
- [ ] secrets/redirect URLs/CORS/rate limits خاصة بالبيئة ومراجعة.
- [ ] مزودات الرسائل والتكاملات معتمدة، ولا بيانات تجريبية تصل لمستخدم حقيقي.
- [ ] إعدادات تخزين الوثائق والروابط العامة/المؤقتة مختبرة.
- [ ] alerts وdashboards وrunbooks ومالك on-call محدد.
- [ ] backup restore وrollback/forward-fix مجربان.
- [ ] موافقة مالك المنتج/الأمن/البيانات موثقة قبل production.
