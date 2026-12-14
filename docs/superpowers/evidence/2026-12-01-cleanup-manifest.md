# سجل تنظيف المستودع — 2026-12-01

## عناصر الحذف المعتمد

### مؤقتة ومحلية

- `.tmp/` — مخرجات Postgres/اختبارات محلية، غير مطلوبة للبناء.
- `.DS_Store` — بيانات Finder محلية.
- `.env.local.bak-20261130` — نسخة احتياطية محلية لملف بيئة.

### أدلة مراجعة مرئية غير تشغيلية

- `.impeccable/` — لقطات ومخرجات مراجعات سابقة، غير مستوردة في التطبيق وغير مطلوبة للبناء أو النشر.

### صور معاينة جذرية غير مرتبطة

- `ar-screenshot.png`
- `preview-coding-c1.png`
- `preview-coding-c2.png`
- `preview-discussion-c1.png`
- `preview-discussion-c2.png`
- `preview-fair-students-official-logo.png`
- `preview-family-c1.png`
- `preview-family-c2.png`
- `preview-innovators-c1.png`
- `preview-innovators-c2.png`
- `preview-presentation-c1.png`
- `preview-presentation-c2.png`
- `preview-python-c1.png`
- `preview-python-c2.png`
- `preview-stage1.png`
- `preview-stage2-v2.png`
- `preview-stage2.png`
- `preview-stage3.png`
- `preview-stage4.png`
- `preview-success-boy-c1.png`
- `preview-success-boy-c2.png`
- `preview-tech-english-hero.png`
- `preview-tech-english-royalblue-clean.png`
- `preview-tech-english-small.png`
- `preview-techmakers-c1.png`
- `preview-techmakers-c2.png`

### روابط رمزية خارجية

- `scripts/emo-service.sh`
- `scripts/emo-backup.sh`
- `scripts/emo-restore.sh`

الروابط تشير إلى مسار خارج المستودع (`Emo-AI-Gateway`) ولا تدخل في package scripts أو بناء التطبيق.

### وثائق مراجعات تاريخية أو غير تشغيلية

- تقارير وملاحظات المراجعة التاريخية المذكورة في سجل الحذف.

هذه تقارير/ملاحظات تاريخية وليست ملفات تشغيل أو عقودًا حالية. الحالة الحالية موثقة في `35-publish-readiness-review.md` والوثائق الأساسية المعتمدة.

## عناصر محمية من الحذف

- `src/`, `public/`, `supabase/`, `tests/`, `scripts/` باستثناء الروابط المذكورة أعلاه.
- `design-preview/`, `web/`، و`17-visual-baseline.sha256`.
- `01-product-brief.md`, `03-roles-workflows-decisions.md`, `06-architecture-decisions.md`, `08-security-and-rls.md`, `11-operations-and-quality.md`, `12-implementation-backlog.md`, `16-agent-work-orders.md`, `18-story-traceability.md`, `19-visual-system-contract.md`, `20-agent-execution-ledger.md`, `35-publish-readiness-review.md`, `AGENTS.md`, `README.md`.
- `docs/superpowers/` والوثائق الجديدة الخاصة بهذه المهمة.

## نتائج فحص المراجع قبل الحذف

- لا توجد مراجع إلى صور `preview-*.png` أو `ar-screenshot.png`.
- لا توجد مراجع تشغيلية إلى `.impeccable/` أو `.tmp/`.
- الأصول المستخدمة في `src`, `public`, `web`, و`design-preview` لم تدخل قائمة الحذف.
- لا يوجد حذف لمفاتيح أو ملفات `.env.local` الفعلي؛ يبقى خارج Git حسب `.gitignore`.
