# Writing tone for Arabic copy

Owner decision 2026-12-21 (UX finding D-14, option ج). One rule, one boundary.
It exists because the same screen used to carry both registers at once —
`/ar/admissions` said «مفيش تسجيل حضوري» in one paragraph and «تُعرض على لجنة
القبول الرسمية» in the next — and a visitor reads that as carelessness.

## The rule

| Where | Register | Example in the codebase |
|---|---|---|
| Buttons and calls to action | Egyptian colloquial (عامية مصرية) | «سجّل دلوقتي» · «شوف البرامج» · «ابعت الطلب» · «كلّمنا على واتساب» |
| Content and policies | Simplified formal Arabic (فصحى مبسطة) | «التسجيل يتم أونلاين من الموقع فقط، ولا يوجد تسجيل حضوري في المقر.» |

"Simplified formal" means فصحى with short sentences and no archaic or
bureaucratic constructions. It is not a licence to sound like a ministry.

## The boundary test

Ask what the string is doing.

- **Asking the visitor to do something** → colloquial. Buttons, links that
  invite an action, the heading directly above such a block, the label inside
  a submit button while it works («جارٍ الإرسال…» is the exception: a progress
  label is a status, so it stays formal).
- **Telling the visitor something** → formal. Paragraphs, section headings,
  status panels, error and confirmation messages, legal and policy text,
  form field labels and validation messages.
- **Both in one passage** → it is a defect, whichever side it started on. Split
  it, or move the action out of the paragraph and into a button.

Two things the rule does not authorise:

1. Rewriting long formal passages into colloquial. Formal passages stay formal;
   they only get shorter sentences where they are genuinely hard to read.
2. Inventing copy. The rule chooses a register, not a message. Wording,
   claims, contact details and anything a visitor could rely on remain the
   owner's decisions.

## Where it applies

Every visitor-facing surface: the public pages, the placement test, the call
request, certificate verification, the footer, the not-found screen and the
sign-in page. In this repository that is `src/app/publicPages.tsx`,
`src/pages/`, and the visitor-facing parts of `src/features/` (contact-request,
placement-test, certificates, auth).

## What this pass changed

Content moved to simplified formal Arabic (the visitor was being told something):

| String | File | Why it fell on the content side |
|---|---|---|
| «التسجيل بيتم أونلاين… ومفيش تسجيل حضوري» → «التسجيل يتم أونلاين… ولا يوجد تسجيل حضوري» | publicPages.tsx | Statement of fact in a paragraph |
| «سيب اسمك ورقمك… مش محتاجين رقم قومي» → «اترك اسمك ورقمك… لا نحتاج رقمًا قوميًا» | publicPages.tsx | Paragraph describing what the request needs |
| «التسجيل أونلاين مقفول دلوقتي» → «التسجيل أونلاين مغلق حاليًا» | publicPages.tsx | Closed-state panel title |
| «مش قادرين نتأكد من حالة التسجيل» → «تعذّر التحقق من حالة التسجيل» | publicPages.tsx | Status message |
| «مفيش برنامج مفتوح للتسجيل… تقدر تكلمنا» → «لا يوجد برنامج مفتوح… تواصل معنا» | publicPages.tsx | Closed-state body |
| «عشان منعرضش استمارة ممكن متتسجلش» → «لتفادي عرض استمارة قد لا تُسجَّل» | publicPages.tsx | Explains a behaviour, tells the visitor something |
| «تعذر إرسال طلب الالتحاق، فمفيش أي بيانات اتسجلت» → «تعذّر… ولم تُسجَّل أي بيانات» | publicPages.tsx | Error message |
| «أكمل باقي خطوات التسجيل، وتقدر تغيّر» → «…ويمكنك تغيير» | publicPages.tsx | Form help text |
| «أوفلاين — غير متاح دلوقتي» → «أوفلاين — غير متاح حاليًا» | publicPages.tsx | Field status |
| «تقدر تتواصل مع الأكاديمية» → «يمكنك التواصل مع الأكاديمية» | publicPages.tsx | Section paragraph |
| «الطلب ده مش التسجيل النهائي… بنسجل… بتستخدمهم» → «هذا الطلب ليس… نسجّل… وتستخدمهما» | ContactRequestPage.tsx | Page intro and body |
| «الطلب بيحتاج حاجتين بس» → «الطلب يحتاج عنصرين فقط» | ContactRequestPage.tsx | Section heading |
| «مش بنطلبه دلوقتي» → «غير مطلوب حاليًا» | ContactRequestPage.tsx | List heading |
| «مفيش بيانات تانية اتسجلت، ومفيش رسوم اتدفعت» → «لم تُسجَّل بيانات أخرى، ولم تُدفع أي رسوم» | ContactRequestPage.tsx | Confirmation message |
| «التسجيل مقفول حالياً، فمفيش حاجة اتسجلت» → «التسجيل مغلق حاليًا، ولم يُسجَّل أي شيء» | ContactRequestPage.tsx | Status |
| «مقدرناش نسجل الطلب» → «فلم نتمكن من تسجيل الطلب» | ContactRequestPage.tsx | Error message |
| «قائمة البرامج مش متاحة دلوقتي» → «قائمة البرامج غير متاحة حاليًا» | ContactRequestPage.tsx | Select placeholder |
| «مش محدد — حدد معايا في المكالمة» → «غير محدد — نحدده في المكالمة» | ContactRequestPage.tsx | Select placeholder |
| «أوافق إن الأكاديمية تتواصل معايا» → «أوافق على أن تتواصل معي الأكاديمية» | ContactRequestPage.tsx | Consent label |
| «الرقم ده مش رقم شهادة صحيح» → «هذا ليس رقم شهادة صحيحًا» | CertificateLookupPage.tsx | Validation message |
| «الصفحة دي للتحقق… مش لعرض ملفها» → «هذه الصفحة للتحقق… وليست لعرض ملفها» | CertificateLookupPage.tsx | Explanation |
| «التحقق الإلكتروني مش متاح دلوقتي» → «التحقق الإلكتروني غير متاح حاليًا» | CertificateLookupPage.tsx | Status heading |
| «الأسئلة ليها وقت محدد، وما ينفعش ترجع» → «الأسئلة لها وقت محدد، ولا يمكن الرجوع» | PlacementTestPage.tsx | Readiness instruction |
| «نتيجتك أعلى من آخر مستوى… سيب بياناتك ونرجعلك» → «…اترك بياناتك وسنعود إليك» | PlacementTestPage.tsx | Result guidance |

Calls to action moved to colloquial (the visitor was being asked to do something):

| String | File | Why it fell on the action side |
|---|---|---|
| «استكشف برامجنا» → «شوف برامجنا» | AboutPage.tsx | Button to the programmes list |
| «عرض البرامج» → «شوف البرامج» | AboutPage.tsx, publicPages.tsx | Button to the programmes list |
| «قدّم الآن» → «قدّم دلوقتي» | HomePage.tsx | Hero button |
| «استكشاف المسار» → «شوف المسار» | publicPages.tsx | Button inside a track card |
| «تسجيل في هذا المسار» → «سجّل في المسار ده» | publicPages.tsx | Link into admissions |
| «ابدأ التسجيل» → «سجّل دلوقتي» | publicPages.tsx, TechnoMathContent.tsx | Button into admissions |
| «تحقق الآن» → «اتحقق دلوقتي» | CertificateLookupPage.tsx | Submit button, and the note that names it |

## What this pass deliberately did not change

- **Programme and marketing body copy** (programme summaries, the FAQ answers
  on `/ar/tech-makers`, the About story). It is consistently colloquial, it is
  the academy's voice, and converting it is an editorial decision about that
  voice rather than a mechanical pass. Owner's call if he wants it.
- **The owner's own wording.** Where he wrote a line himself — the four
  registration steps, «الخطوات دي بتبدأ لما التسجيل يفتح.» — it stays as he
  wrote it.
- **The authenticated workspaces** (student, guardian, trainer, supervisor,
  admin desks). Around two hundred strings, none of them visitor-facing, and a
  separate pass with its own review.

## Enforcing it

`tests/unit/writingTone.test.ts` reads the visitor-facing files and fails on two
things:

1. a button or call-to-action label that contains a formal connective
   (يمكنك، يجب، ينبغي، تعذّر، حاليًا، يُرجى، لم يتم);
2. a single string that contains both a formal connective and a colloquial
   marker (مش، مفيش، دلوقتي، بيتم، بتستخدم، تقدر، هتتواصل، بنعرض، مقدرناش،
   عشان، كده، حاجتين) — the actual D-14 defect, both registers inside one
   sentence.

Run on `c134a92` it fails with four strings, all of them the ones this decision
was raised about; on the patched tree it passes. Adding a string to the
exemption list is a decision, so each entry carries the reason it sits on the
side it sits on.
