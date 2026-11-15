import heroTka from './assets/hero-tka.webp';
const programs = [
  { id: "tech-makers", title: "Tech Makers", summary: "Explore technology through guided practice, creative problem-solving, and projects.", mark: "TM" },
  { id: "techno-math", title: "Techno Math", summary: "Discover mathematical ideas through a practical, technology-connected learning path.", mark: "TM" },
  { id: "tech-english", title: "Tech English", summary: "Build English communication skills through a learning path connected to technology.", mark: "TE" },
  { id: "digitalization", title: "Digitalization", summary: "Explore digital tools and practical skills for a changing world.", mark: "DX" },
  { id: "free-courses", title: "Free Courses", summary: "Explore free learning opportunities and access course content after registration activation.", mark: "FC" },
];

const pageId = document.body.dataset.page || "home";
// Static Arabic pages live one directory below /web/ (e.g. /web/ar/), so the
// relative asset URLs generated below must be prefixed to resolve from there.
// "" for /web/*.html, "../" for /web/ar/*.html — pages.js stays the single
// generator for both roots (owner-approved fix, Nov 2026).
const assetBase = location.pathname.includes("/web/ar/") ? "../" : "";
const headerRoot = document.querySelector("#site-header");
const pageRoot = document.querySelector("#page-content");
const footerRoot = document.querySelector("#site-footer");

function programLinks() {
  return programs.map((program) => `<a href="${program.id}.html">${program.title}</a>`).join("");
}

function renderHeader() {
  const logo = assetBase + "assets/logo-blue-header.webp";
  const wing = "/design-preview/assets/header-wing-white.png";

  headerRoot.innerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <div class="home-top-frame"><header class="site-header"><div class="header-inner wrap header-home">
      <a class="brand" href="/" aria-label="TKA Egypt home"><img src="${logo}" alt="TKA Egypt"></a>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-nav" aria-label="Open navigation"><span></span><span></span><span></span></button>
      <nav class="primary-nav" id="primary-nav" aria-label="Main navigation">
        <a class="nav-link ${pageId === "home" ? "active" : ""}" href="/">Home</a>
        <a class="nav-link ${pageId === "about" ? "active" : ""}" href="/about">About Us</a>
        <div class="nav-dropdown"><button class="nav-link dropdown-trigger" type="button" aria-expanded="false">Programs <span aria-hidden="true">⌄</span></button><div class="dropdown-panel"><a href="programs.html">All programs</a>${programLinks()}</div></div>
        <a class="nav-link ${pageId === "admissions" ? "active" : ""}" href="admissions.html">Admissions</a>
        <a class="nav-link ${pageId === "certificate" ? "active" : ""}" href="certificate.html">Certificate</a>
      </nav>
      <a class="login-button" href="login.html">Login</a>
      <img class="header-wing wing-left" src="${wing}" alt="" aria-hidden="true">
      <img class="header-wing wing-right" src="${wing}" alt="" aria-hidden="true">
    </div></header></div>`;
}

function hero({ eyebrow, title, copy, image, action, className = "" }) {
  return `<section class="hero ${className}" style="--hero-image:url('${image}')"><div class="hero-shade"></div><div class="hero-content wrap">
    ${eyebrow ? `<p class="eyebrow"><span></span>${eyebrow}</p>` : ""}<h1>${title}</h1>${copy ? `<p class="hero-copy">${copy}</p>` : ""}
    ${action ? `<div class="hero-actions"><a class="button button-light" href="${action.href}">${action.label}<span aria-hidden="true">→</span></a></div>` : ""}
  </div></section>`;
}

function programCard(program) {
  return `<article class="program-card"><div class="program-mark" aria-hidden="true">${program.mark}</div><p class="eyebrow eyebrow-blue"><span></span> LEARNING PATHWAY</p><h2>${program.title}</h2><p>${program.summary}</p><a class="inline-link" href="${program.id}.html">Explore this program <span aria-hidden="true">→</span></a></article>`;
}

function renderHome() {
  return `${hero({
    title: "We combine learning and technology<br>to build practical skills.",
    image: heroTka,
    action: { href: "admissions.html", label: "Explore admissions" },
    className: "hero-home",
  })}
  <section class="home-intro section wrap"><p class="eyebrow eyebrow-blue"><span></span> LEARNING THAT MOVES YOU FORWARD</p><div><h2>Ideas become skills<br>when you put them to work.</h2><p class="intro-copy">Explore learning pathways made for curious minds—combining technology, creativity, and hands-on practice.</p><a class="inline-link" href="programs.html">Explore our programs <span aria-hidden="true">→</span></a></div></section>
  <section class="program-section section"><div class="wrap section-heading"><div><p class="eyebrow eyebrow-blue"><span></span> LEARNING PATHWAYS</p><h2>Find a place to begin.</h2></div><a class="inline-link" href="programs.html">All programs <span aria-hidden="true">→</span></a></div><div class="program-grid wrap">${programs.map(programCard).join("")}</div></section>
  <section class="callout section"><div class="wrap callout-inner"><p class="eyebrow"><span></span> YOUR NEXT STEP</p><h2>Ready to start learning?</h2><p>Review the admissions information and choose a course to begin your registration.</p><a class="button button-light" href="admissions.html">View admissions <span aria-hidden="true">→</span></a></div></section>`;
}

function renderAbout() {
  return `${hero({
    eyebrow: "ABOUT TKA EGYPT",
    title: "A place to learn.<br>A space to create.",
    copy: "We bring learning and technology together—helping every learner turn curiosity into confidence and ideas into action.",
    image: "/web/assets/about-hero.webp",
    action: { href: "programs.html", label: "Explore our programs" },
    className: "hero-about",
  })}
  <section class="section wrap about-story"><p class="eyebrow eyebrow-blue"><span></span> OUR APPROACH</p><div><h2>Learning is powerful<br>when it becomes real.</h2><p class="intro-copy">At TKA Egypt, learners explore technology through guided practice, creative problem-solving, and projects that make knowledge meaningful.</p></div></section>
  <section class="about-values wrap"><article><span>01</span><h3>Explore</h3><p>Ask questions, discover possibilities, and build curiosity.</p></article><article><span>02</span><h3>Create</h3><p>Turn ideas into practical projects through guided learning.</p></article><article><span>03</span><h3>Grow</h3><p>Build skills step by step and move forward with confidence.</p></article></section>
  <section class="section callout"><div class="wrap callout-inner"><p class="eyebrow"><span></span> LEARN WITH TKA</p><h2>Explore the learning pathways.</h2><a class="button button-light" href="programs.html">View programs <span aria-hidden="true">→</span></a></div></section>`;
}

function renderPrograms() {
  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> TKA EGYPT</p><h1>Programs</h1><p>Explore the learning pathways currently presented by TKA Egypt.</p></div></section>
    <section class="section"><div class="program-grid wrap">${programs.map(programCard).join("")}</div></section>`;
}

const COUNTRIES = [
  { value: "EG", ar: "جمهورية مصر العربية", en: "Egypt" },
  { value: "SA", ar: "المملكة العربية السعودية", en: "Saudi Arabia" },
  { value: "AE", ar: "الإمارات العربية المتحدة", en: "United Arab Emirates" },
  { value: "KW", ar: "الكويت", en: "Kuwait" },
  { value: "QA", ar: "قطر", en: "Qatar" },
  { value: "BH", ar: "البحرين", en: "Bahrain" },
  { value: "OM", ar: "عُمان", en: "Oman" },
  { value: "JO", ar: "الأردن", en: "Jordan" },
  { value: "LB", ar: "لبنان", en: "Lebanon" },
  { value: "SY", ar: "سوريا", en: "Syria" },
  { value: "PS", ar: "فلسطين", en: "Palestine" },
  { value: "LY", ar: "ليبيا", en: "Libya" },
  { value: "TN", ar: "تونس", en: "Tunisia" },
  { value: "DZ", ar: "الجزائر", en: "Algeria" },
  { value: "MA", ar: "المغرب", en: "Morocco" },
  { value: "SD", ar: "السودان", en: "Sudan" },
  { value: "YE", ar: "اليمن", en: "Yemen" },
  { value: "OTHER", ar: "دولة أخرى", en: "Other country" }
];

// Age-band per program id (static mirror of DB min_age/max_age used by the live app).
const PROGRAM_AGE = {
  "tech-makers": [8, 18],
  "techno-math": [10, 20],
  "tech-english": [8, 18],
  "digitalization": [20, 30],
  "free-courses": [8, 99]
};

// Admission validation rules (owner-directed, Nov 05, 2026) — mirrored in
// src/app/publicPages.tsx. Full name >= 12 chars, Egyptian phone, valid email,
// national ID exactly 14 digits. Age bounds come from the selected programme
// (`data-min-age` / `data-max-age` on each option), not from a global constant.
const ADMISSIONS_PHONE_PATTERN = "(?:\\+?20|0020|0)?(?:1[0125][0-9]{8}|[2-9][0-9]{7,8})";

function isoYearsAgo(years) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  return date.toISOString().slice(0, 10);
}

// Owner directive (Nov 05, 2026): the programme comes first, because the age
// window is now defined by the selected programme, not by a global 8–30 rule.
const ADMISSIONS_STEPS = [
  { id: "program", ar: "بيانات البرنامج والتسجيل", en: "Program & enrollment" },
  { id: "personal", ar: "البيانات الشخصية", en: "Personal details" },
  { id: "contact", ar: "بيانات التواصل", en: "Contact details" },
  { id: "address", ar: "العنوان والبريد الإلكتروني", en: "Address & Email" },
  { id: "id", ar: "المعرف الشخصي — رقم الهوية القومية", en: "Student national ID" }
];

const ADMISSIONS_STEPPER_CSS = `<style>
.steps-progress{display:grid;gap:8px;margin:4px 0 18px}
.steps-progress-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.steps-progress-step{font-size:12px;font-weight:800;color:var(--blue,#0846ed);letter-spacing:.01em}
.steps-progress-name{font-size:13px;font-weight:700;color:var(--ink,#191818)}
.steps-progress-track{position:relative;overflow:hidden;height:8px;border-radius:999px;background:#e6e8ec}
.steps-progress-fill{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--blue,#0846ed),#2f6bff);transition:width .28s ease}
.step-panel{display:grid;gap:16px}
.step-panel[hidden]{display:none}
.step-panel>.step-title{margin:0;font:700 16px var(--font-ui,system-ui,sans-serif);color:var(--ink,#191818)}
.step-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:4px}
.step-actions .button,.step-actions .button-secondary{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:44px;padding:0 18px;font-size:13px;font-weight:800}
.step-actions .button-secondary{border:1px solid var(--line,#e5e6e8);border-radius:6px;background:#fff;color:var(--ink,#191818);cursor:pointer}
.step-actions .button-secondary:hover{border-color:var(--blue,#0846ed);color:var(--blue,#0846ed)}
.form-message.is-error{margin:0;color:var(--danger,#dc2626);font-size:12px;font-weight:700;line-height:1.6;white-space:pre-line}
.step-panel .field-invalid,.step-panel .field-invalid:focus{border-color:var(--danger,#dc2626)!important;box-shadow:0 0 0 3px rgba(220,38,38,.12)}
@media(max-width:700px){.steps-progress{margin-bottom:14px}.steps-progress-name{font-size:12px}.step-actions{align-items:stretch}.step-actions .button,.step-actions .button-secondary{width:100%;max-width:none;justify-content:center}}
</style>`;

function renderAdmissions() {
  const isAr = document.body.dataset.lang === "ar";
  const selected = new URLSearchParams(location.search).get("program") || "";
  const grid = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px';
  const t = {
    eyebrow: isAr ? "خطوتك التالية" : "TAKE YOUR NEXT STEP",
    h1: isAr ? "القبول والتسجيل" : "Admissions",
    intro: isAr
      ? "راجع متطلبات وشروط الالتحاق واختر البرنامج المناسب لبدء إجراءات التسجيل."
      : "Review the registration information and choose a course to continue.",
    eyebrowBlue: isAr ? "تسجيل الكورسات" : "COURSE REGISTRATION",
    h2: isAr ? "ابدأ طلب التحاقك." : "Start your registration.",
    introCopy: isAr
      ? "يتطلب تسجيل الكورسات تقديم بيانات الطالب وولي الأمر. تُعالج الطلبات عبر لجنة القبول الرسمية للأكاديمية وفق معايير الأمان والخصوصية المعتمدة."
      : "Course registration requires student and guardian details. Applications are reviewed and approved according to academy standards.",
    notice: isAr
      ? "تُسجَّل بيانات الكورس في سجل القبول باسمك الحالي فقط، وذلك بعد اعتمادك عبر تفعيل حسابك بالأكاديمية. البيانات الحساسة (الرقم القومي، الهاتف، العنوان) لا تُرسل قبل اعتماد مسار الإرسال المشفر."
      : "Only the course record is stored — and only after your account is activated at the academy. Sensitive data (national ID, phone, address) are not sent until the encrypted transmission path is approved.",
    studentName: isAr ? "الاسم الثلاثي (بالإنجليزية)" : "Student full name (English)",
    studentNamePlaceholder: isAr ? "مثال: Ahmed Mohamed Hassan" : "e.g., Ahmed Mohamed Hassan",
    dob: isAr ? "تاريخ الميلاد" : "Date of birth",
    country: isAr ? "الدولة" : "Country",
    countryOptionAr: "جمهورية مصر العربية",
    address: isAr ? "العنوان التفصيلي" : "Detailed address",
    addressPlaceholder: isAr
      ? "المحافظة / المدينة / الشارع / رقم المبنى / علامة مميزة"
      : "Governorate / City / Street / Building / Landmark",
    email: isAr ? "البريد الإلكتروني للطالب أو ولي الأمر" : "Student or guardian email",
    guardianPhone: isAr ? "رقم هاتف ولي الأمر" : "Guardian phone",
    guardianPhonePlaceholder: isAr ? "مثال: 010######### أو +20…" : "e.g., 010######### or +20…",
    whatsapp: isAr ? "رقم WhatsApp للمتابعة" : "WhatsApp for follow-up",
    whatsappPlaceholder: isAr ? "مثال: 010######### أو +20…" : "e.g., 010######### or +20…",
    nationalId: isAr ? "الرقم القومي للطالب (14 رقماً)" : "Student national ID (14 digits)",
    program: isAr ? "اختر البرنامج التدريبي أولًا" : "Choose the training programme first",
    chooseCourse: isAr ? "اختر برنامجًا..." : "Choose a programme...",
    submit: isAr ? "إرسال طلب الالتحاق" : "Submit Application",
    noPrograms: isAr ? "لا توجد برامج منشورة للتسجيل حاليًا" : "No published programmes are open for registration yet",
    programHintEmpty: isAr
      ? "اختيار البرنامج يحدد نطاق العمر المقبول في الخطوة التالية."
      : "The programme you pick defines the accepted age range used in the next step.",
    submitting: isAr ? "جارٍ الإرسال…" : "Submitting…",
    submitted: isAr ? "تم استلام الطلب" : "Application received",
    demoNote: isAr
      ? "هذه المعاينة لا ترسل بياناتك — التطبيق الموزون يعمل عبر حسابك بعد تفعيله بالأكاديمية."
      : "This preview does not send your data — the live registration runs through your academy-activated account."
  };

  const coursePool = programs.filter((program) => program.id !== "free-courses");

  const courseOptions = coursePool
    .map((program) => {
      const [minA, maxA] = PROGRAM_AGE[program.id] || [8, 99];
      const ageText = isAr ? `من ${minA} إلى ${maxA} سنة` : `ages ${minA}–${maxA}`;
      return `<option value="${program.id}"${selected === program.id ? " selected" : ""} data-title="${program.title}" data-min-age="${minA}" data-max-age="${maxA}">${program.title} (${ageText})</option>`;
    })
    .join("");

  return `${ADMISSIONS_STEPPER_CSS}
  <section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> ${t.eyebrow}</p><h1>${t.h1}</h1><p>${t.intro}</p></div></section>
  <section class="section wrap form-layout"><div><p class="eyebrow eyebrow-blue"><span></span> ${t.eyebrowBlue}</p><h2>${t.h2}</h2><p class="intro-copy">${t.introCopy}</p><p class="notice">${t.notice}</p></div>
    <form class="panel-form" data-preview-form data-admissions-stepper autoComplete="off">
      <div class="steps-progress" role="group" aria-label="${isAr ? "تقدم التسجيل" : "Registration progress"}">
        <div class="steps-progress-head">
          <span class="steps-progress-step" data-progress-step></span>
          <span class="steps-progress-name" data-progress-name></span>
        </div>
        <div class="steps-progress-track" role="progressbar" aria-valuemin="1" aria-valuemax="${ADMISSIONS_STEPS.length}" aria-valuenow="1" data-progress-track>
          <span class="steps-progress-fill" data-progress-fill style="width:${100 / ADMISSIONS_STEPS.length}%"></span>
        </div>
      </div>
      <div class="step-panel" data-step="0" data-step-ar="بيانات البرنامج والتسجيل" data-step-en="Program & enrollment">
        <h3 class="step-title">${isAr ? "بيانات البرنامج والتسجيل" : "Program & enrollment"}</h3>
        <label>${t.program}<select name="program" required data-program-select><option value="" disabled selected>${coursePool.length === 0 ? t.noPrograms : t.chooseCourse}</option>${courseOptions}</select></label>
        <p class="form-footnote" id="age-note" role="status" aria-live="polite">${t.programHintEmpty}</p>
        <p class="form-footnote">${t.demoNote}</p>
      </div>
      <div class="step-panel" data-step="1" data-step-ar="البيانات الشخصية" data-step-en="Personal details" hidden>
        <h3 class="step-title">${isAr ? "البيانات الشخصية" : "Personal details"}</h3>
        <div style="${grid}">
          <label>${t.studentName}<input type="text" name="student-name" required minlength="12" autoComplete="name" pattern="[A-Za-z\\s'\\-]+" title="${isAr ? 'الاسم بالإنجليزية، 12 حرفًا على الأقل' : 'English letters only, at least 12 characters'}" placeholder="${t.studentNamePlaceholder}"></label>
          <label>${t.dob}<input type="date" name="dob" required data-dob-input title="${isAr ? 'اختر البرنامج أولًا لتحديد نطاق العمر' : 'Choose the programme first to set the age range'}"></label>
        </div>
        <label>${t.country}<select name="country" required>${COUNTRIES.map((c) => `<option value="${c.value}">${isAr ? c.ar : c.en}</option>`).join("")}</select></label>
        <p class="form-footnote" id="age-range-note" role="status" aria-live="polite"></p>
      </div>
      <div class="step-panel" data-step="2" data-step-ar="بيانات التواصل" data-step-en="Contact details" hidden>
        <h3 class="step-title">${isAr ? "بيانات التواصل" : "Contact details"}</h3>
        <div style="${grid}">
          <label>${t.guardianPhone}<input type="tel" name="guardian-phone" required inputMode="tel" maxLength="16" pattern="${ADMISSIONS_PHONE_PATTERN}" title="${isAr ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}" placeholder="${t.guardianPhonePlaceholder}"></label>
          <label>${t.whatsapp}<input type="tel" name="whatsapp" required inputMode="tel" maxLength="16" pattern="${ADMISSIONS_PHONE_PATTERN}" title="${isAr ? 'مثال: 01012345678 أو +201012345678' : 'e.g. 01012345678 or +201012345678'}" placeholder="${t.whatsappPlaceholder}"></label>
        </div>
      </div>
      <div class="step-panel" data-step="3" data-step-ar="العنوان والبريد الإلكتروني" data-step-en="Address & Email" hidden>
        <h3 class="step-title">${isAr ? "العنوان والبريد الإلكتروني" : "Address & Email"}</h3>
        <label>${t.address}<input type="text" name="address" required autoComplete="street-address" placeholder="${t.addressPlaceholder}"></label>
        <label>${t.email}<input type="email" name="email" required autoComplete="email"></label>
      </div>
      <div class="step-panel" data-step="4" data-step-ar="المعرف الشخصي — رقم الهوية القومية" data-step-en="Student national ID" hidden>
        <h3 class="step-title">${isAr ? "المعرف الشخصي — رقم الهوية القومية" : "Student national ID"}</h3>
        <label>${t.nationalId}<input type="text" name="national-id" required inputMode="numeric" pattern="[0-9]{14}" minlength="14" maxlength="14" placeholder="29901011234567" autoComplete="off"></label>
      </div>
      <p class="form-message" data-step-error role="alert" hidden></p>
      <div class="step-actions">
        <button type="button" class="button-secondary" data-prev hidden>${isAr ? "السابق" : "Previous"}</button>
        <button type="button" class="button button-blue" data-next>${isAr ? "التالي" : "Next"} <span aria-hidden="true">→</span></button>
        <button type="submit" class="button button-blue" data-submit hidden>${t.submit} <span aria-hidden="true">→</span></button>
      </div>
      <p class="form-message" role="status" aria-live="polite"></p>
    </form>
  </section>`;
}

function initAdmissionsStepper() {
  const form = document.querySelector("form[data-admissions-stepper]");
  if (!form) return;

  const panels = Array.from(form.querySelectorAll(".step-panel"));
  const progressStepEl = form.querySelector("[data-progress-step]");
  const progressNameEl = form.querySelector("[data-progress-name]");
  const progressTrack = form.querySelector("[data-progress-track]");
  const progressFill = form.querySelector("[data-progress-fill]");
  const prevBtn = form.querySelector("[data-prev]");
  const nextBtn = form.querySelector("[data-next]");
  const submitBtn = form.querySelector("[data-submit]");
  const dob = form.querySelector('input[name="dob"]');
  const programSelect = form.querySelector('select[name="program"]');
  const note = form.querySelector("#age-note");
  const rangeNote = form.querySelector("#age-range-note");
  const errorEl = form.querySelector("[data-step-error]");
  const isAr = document.body.dataset.lang === "ar";

  if (!panels.length || !progressFill || !prevBtn || !nextBtn || !submitBtn) return;

  const total = panels.length;
  let currentStep = 0;

  function computeAge(iso) {
    if (!iso) return null;
    const dobDate = new Date(iso);
    if (Number.isNaN(dobDate.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dobDate.getFullYear();
    const monthDiff = today.getMonth() - dobDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dobDate.getDate())) age -= 1;
    return age;
  }

  function programAgeRange() {
    if (!programSelect || !programSelect.value) return null;
    const option = programSelect.options[programSelect.selectedIndex];
    if (!option) return null;
    const rawMin = option.dataset.minAge;
    const rawMax = option.dataset.maxAge;
    const min = rawMin === undefined || rawMin === "" ? null : Number(rawMin);
    const max = rawMax === undefined || rawMax === "" ? null : Number(rawMax);
    return {
      min: Number.isFinite(min) ? min : null,
      max: Number.isFinite(max) ? max : null,
      title: option.dataset.title || option.textContent.replace(/\s*\([^)]*\)\s*$/, "").trim()
    };
  }

  function formatAgeRange(min, max) {
    if (min !== null && max !== null) {
      return isAr ? "من " + min + " إلى " + max + " سنة" : min + "–" + max + " years";
    }
    if (min !== null) return isAr ? min + " سنة فأكثر" : min + " years and above";
    if (max !== null) return isAr ? "حتى " + max + " سنة" : "up to " + max + " years";
    return isAr ? "جميع الأعمار" : "all ages";
  }

  // The selected programme defines the age window; the DOB picker is constrained
  // to that window and the note explains it. No course is filtered out of the list.
  function syncProgramRange() {
    const range = programAgeRange();

    if (dob) {
      if (range && range.max !== null) dob.min = isoYearsAgo(range.max);
      else dob.removeAttribute("min");
      if (range && range.min !== null) dob.max = isoYearsAgo(range.min);
      else dob.removeAttribute("max");
      dob.title = range
        ? (isAr ? "البرنامج المختار يقبل " + formatAgeRange(range.min, range.max) : "The selected programme accepts " + formatAgeRange(range.min, range.max))
        : (isAr ? "اختر البرنامج أولًا لتحديد نطاق العمر" : "Choose the programme first to set the age range");
    }

    if (note) {
      note.textContent = range
        ? (isAr
            ? "البرنامج المختار يقبل: " + formatAgeRange(range.min, range.max) + " — سيُتحقق من عمر الطالب في الخطوة التالية."
            : "Programme accepts: " + formatAgeRange(range.min, range.max) + " — the student age is checked in the next step.")
        : (isAr
            ? "اختيار البرنامج يحدد نطاق العمر المقبول في الخطوة التالية."
            : "The programme you pick defines the accepted age range used in the next step.");
    }

    if (rangeNote) {
      rangeNote.textContent = range
        ? (isAr
            ? "يُقبل العمر " + formatAgeRange(range.min, range.max) + " حسب البرنامج المختار (" + range.title + ")."
            : "Accepted age: " + formatAgeRange(range.min, range.max) + " for the selected programme (" + range.title + ").")
        : (isAr
            ? "لم يُحدد برنامج بعد — ارجع للخطوة السابقة واختر البرنامج لتحديد نطاق العمر."
            : "No programme selected yet — go back one step and choose a programme to set the age range.");
    }
  }

  function panelFields(panel) {
    return Array.from(panel.querySelectorAll("input,select,textarea"));
  }

  function fieldMessage(field) {
    const value = (field.value || "").trim();
    const customRules = ["student-name", "dob", "guardian-phone", "whatsapp", "national-id"];

    // Fields without owner-specific rules (email, address, country, program) rely on
    // the native constraint check alone.
    if (!customRules.includes(field.name) && field.checkValidity()) return "";

    switch (field.name) {
      case "student-name": {
        if (!value) return isAr ? "الاسم الثلاثي مطلوب." : "Full name is required.";
        if (!/^[A-Za-z\s'\-]+$/.test(value)) {
          return isAr ? "الاسم الثلاثي بالحروف الإنجليزية فقط." : "Full name must use English letters only.";
        }
        if (value.length < 12) {
          return isAr ? "الاسم الثلاثي لا يقل عن 12 حرفًا." : "Full name must be at least 12 characters.";
        }
        return "";
      }
      case "dob": {
        if (!value) return isAr ? "تاريخ الميلاد مطلوب." : "Date of birth is required.";
        const age = computeAge(value);
        if (age === null || age < 0 || age > 100) {
          return isAr ? "تاريخ الميلاد غير صحيح." : "Date of birth is invalid.";
        }
        const range = programAgeRange();
        if (!range) return isAr ? "يرجى اختيار البرنامج أولًا." : "Please choose a programme first.";
        const belowMin = range.min !== null && age < range.min;
        const aboveMax = range.max !== null && age > range.max;
        if (belowMin || aboveMax) {
          return isAr
            ? "عمر الطالب " + age + " سنة، والبرنامج المختار (" + range.title + ") يقبل " + formatAgeRange(range.min, range.max) + "."
            : "Student age is " + age + ", while " + range.title + " accepts " + formatAgeRange(range.min, range.max) + ".";
        }
        return "";
      }
      case "guardian-phone":
      case "whatsapp": {
        if (!value) return isAr ? "رقم الهاتف مطلوب." : "Phone number is required.";
        if (!new RegExp("^(?:" + ADMISSIONS_PHONE_PATTERN + ")$").test(value)) {
          return isAr
            ? "رقم هاتف غير صحيح — مثال: 01012345678 أو +201012345678."
            : "Invalid phone number — e.g. 01012345678 or +201012345678.";
        }
        return "";
      }
      case "email":
        return isAr ? "البريد الإلكتروني غير صحيح." : "Email address is not valid.";
      case "national-id": {
        if (!value) return isAr ? "الرقم القومي مطلوب." : "National ID is required.";
        if (!/^[0-9]{14}$/.test(value)) {
          return isAr ? "الرقم القومي يجب أن يكون 14 رقمًا." : "National ID must be exactly 14 digits.";
        }
        return "";
      }
      case "address":
        return isAr ? "يرجى إدخال العنوان التفصيلي." : "Please enter the detailed address.";
      case "country":
        return isAr ? "يرجى اختيار الدولة." : "Please select a country.";
      case "program": {
        const optionCount = programSelect
          ? Array.from(programSelect.options).filter((option) => option.value).length
          : 0;
        if (optionCount === 0) {
          return isAr ? "لا توجد برامج منشورة للتسجيل حاليًا." : "No published programmes are open for registration yet.";
        }
        return isAr ? "يرجى اختيار البرنامج الدراسي." : "Please choose a programme.";
      }
      default:
        return isAr ? "قيمة غير صحيحة." : "Invalid value.";
    }
  }

  function validatePanel(index) {
    const panel = panels[index];
    const fields = panel ? panelFields(panel) : [];
    const messages = [];

    fields.forEach((field) => {
      const message = fieldMessage(field);
      const valid = field.checkValidity() && message === "";
      field.classList.toggle("field-invalid", !valid);
      if (!valid && message) messages.push(message);
    });

    return messages;
  }

  function clearStepError() {
    if (!errorEl) return;
    errorEl.hidden = true;
    errorEl.textContent = "";
    errorEl.classList.remove("is-error");
    delete errorEl.dataset.step;
  }

  function showStepError(message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = false;
    errorEl.classList.add("is-error");
    errorEl.dataset.step = String(currentStep);
  }

  function renderStep() {
    panels.forEach((panel, index) => {
      panel.hidden = index !== currentStep;
    });
    const stepNumber = currentStep + 1;
    const stepLabel = isAr ? panels[currentStep].dataset.stepAr : panels[currentStep].dataset.stepEn;
    if (progressStepEl) {
      progressStepEl.textContent = isAr
        ? "الخطوة " + stepNumber + " من " + total
        : "Step " + stepNumber + " of " + total;
    }
    if (progressNameEl) progressNameEl.textContent = stepLabel || "";
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(stepNumber));
      progressTrack.setAttribute(
        "aria-valuetext",
        isAr
          ? "الخطوة " + stepNumber + " من " + total + ": " + (stepLabel || "")
          : "Step " + stepNumber + " of " + total + ": " + (stepLabel || "")
      );
    }
    progressFill.style.width = (stepNumber / total) * 100 + "%";
    if (errorEl && errorEl.dataset.step && errorEl.dataset.step !== String(currentStep)) clearStepError();
    prevBtn.hidden = currentStep === 0;
    nextBtn.hidden = currentStep === total - 1;
    submitBtn.hidden = currentStep !== total - 1;
  }

  function goTo(index) {
    if (index < 0 || index >= total) return;
    currentStep = index;
    renderStep();
  }

  function advance(index) {
    if (index > currentStep) {
      const messages = validatePanel(currentStep);
      if (messages.length > 0) {
        showStepError(messages.join("\n"));
        const panel = panels[currentStep];
        const firstInvalidField = panel ? panel.querySelector(".field-invalid") : null;
        if (firstInvalidField) {
          firstInvalidField.focus();
          firstInvalidField.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        return;
      }
      clearStepError();
    }
    goTo(index);
  }

  form.addEventListener("input", (event) => {
    const field = event.target;
    if (field && field.classList && field.checkValidity && field.checkValidity()) {
      field.classList.remove("field-invalid");
    }
    if (errorEl && !errorEl.hidden) {
      const panel = panels[currentStep];
      const stillInvalid = panel ? panelFields(panel).some((item) => !item.checkValidity()) : false;
      if (!stillInvalid) clearStepError();
    }
  });

  form.addEventListener("submit", (event) => {
    for (let index = 0; index < total; index += 1) {
      const messages = validatePanel(index);
      if (messages.length > 0) {
        event.preventDefault();
        event.stopImmediatePropagation();
        goTo(index);
        showStepError(messages.join("\n"));
        const panel = panels[index];
        const firstInvalidField = panel ? panel.querySelector(".field-invalid") : null;
        if (firstInvalidField) firstInvalidField.focus();
        return;
      }
    }
  }, true);

  prevBtn.addEventListener("click", () => {
    clearStepError();
    goTo(currentStep - 1);
  });
  nextBtn.addEventListener("click", () => advance(currentStep + 1));

  if (programSelect) {
    programSelect.addEventListener("change", syncProgramRange);
  }

  syncProgramRange();
  renderStep();
}

function renderCertificate() {
  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> PUBLIC CERTIFICATE LOOKUP</p><h1>Certificate verification</h1><p>Look up an issued TKA Egypt certificate by certificate number or national ID.</p></div></section>
    <section class="section wrap form-layout"><div><p class="eyebrow eyebrow-blue"><span></span> VERIFY A CERTIFICATE</p><h2>Search the certificate record.</h2><p class="intro-copy">The live certificate registry is not connected in this preview. Searches will not be sent or matched against real records.</p></div><form class="panel-form" data-preview-form><fieldset><legend>Search using</legend><label class="radio-row"><input type="radio" name="lookup-type" value="certificate" checked> Certificate number</label><label class="radio-row"><input type="radio" name="lookup-type" value="national-id"> National ID</label></fieldset><label>Search value<input name="lookup-value" required autocomplete="off"></label><button class="button button-blue" type="submit">Search certificates <span aria-hidden="true">→</span></button><p class="form-message" role="status" aria-live="polite"></p></form></section>`;
}

function valuesGrid(items) {
  return `<section class="about-values wrap">${items.map((item) => `<article><span>${item[0]}</span><h3>${item[1]}</h3><p>${item[2]}</p></article>`).join("")}</section>`;
}

// Tech Makers marketing page (owner-supplied Arabic copy, Nov 2026).
// Mirrors the React /tech-makers page; renders for the English static page
// and (via data-lang="ar") for /web/ar/tech-makers.html when its script loads.
function techMakersTrackCard(isAr, mark, ages, title, focus, track, image) {
  const imgHtml = image ? `<div class="tm-track-thumb"><img src="${image}" alt="${title}" loading="lazy"></div>` : "";
  return `<article class="program-card">${imgHtml}<div class="program-mark" aria-hidden="true">${mark}</div><h2>${title}</h2><p class="track-ages">${ages}</p><p>${focus}</p><a class="inline-link" href="admissions.html?program=tech-makers&track=${track}">${isAr ? "اكتشف المسار" : "Discover this track"} <span aria-hidden="true">→</span></a></article>`;
}

function techMakersSections(isAr) {
  const featureItems = isAr
    ? [
        ["01", "التعلم بالمشاريع", "كل مرحلة تنتهي بمشروع تطبيقي، لا بمجرد دروس نظرية."],
        ["02", "بيئة آمنة ومحفزة", "تفاعل مباشر بين المدرب والطلاب في بيئة تحترم التجربة والخطأ."],
        ["03", "تقسيم دقيق للفئات", "مستويات عمرية ومعرفية مدروسة لكل مجموعة."],
        ["04", "مهارات حقيقية للمستقبل", "تفكير منطقي وحل مشكلات ووعي تقني يدوم."],
        ["05", "ذكاء اصطناعي لكل عمر", "دمج أدوات الذكاء الاصطناعي بشكل يناسب سن الطالب."],
        ["06", "استقلال وشجاعة", "تشجيع التفكير المستقل وتقليص الخوف من الخطأ."],
        ["07", "احترام الفروق الفردية", "دعم الإبداع واختلاف كل طالب في الإيقاع والاهتمام."],
      ]
    : [
        ["01", "Project-based learning", "Every stage ends in a hands-on project, not just lessons."],
        ["02", "A safe, motivating space", "Direct coach interaction that respects trial and error."],
        ["03", "Precise grouping", "Studied age and knowledge levels for each group."],
        ["04", "Real future skills", "Logical thinking, problem-solving, lasting tech awareness."],
        ["05", "AI for every age", "AI tools introduced in a way that fits the student’s age."],
        ["06", "Independence and courage", "Independent thinking, with less fear of making mistakes."],
        ["07", "Respect for differences", "Supporting each student’s own pace, voice, and interests."],
      ];

  const impactItems = isAr
    ? [
        ["01", "تفكير منظّم ومنطقي", "يبدأ الطفل بتقسيم المشكلة إلى خطوات واضحة."],
        ["02", "ثقة أعلى بالنفس", "يرى نتيجة عمله ويجرؤ على المحاولة مرة أخرى."],
        ["03", "مهارات إبداع", "يحوّل أفكاره إلى مشاريع وتطبيقات يصممها بنفسه."],
        ["04", "حل المشكلات", "يكتسب أدوات للتعامل مع التحديات بدلًا من تجنبها."],
        ["05", "استخدام واعٍ للتكنولوجيا", "يميّز بين الاستخدام المفيد والاستهلاك العشوائي."],
        ["06", "مشاريع حقيقية", "يبني تطبيقات وألعابًا يعرضها ويتابع تطويرها."],
        ["07", "تفكير مستقبلي", "يستعد لمهارات وتخصصات يحتاجها الغد."],
      ]
    : [
        ["01", "Organized, logical thinking", "Breaking problems into clear, manageable steps."],
        ["02", "More self-confidence", "Seeing real results and daring to try again."],
        ["03", "Creative skills", "Turning his own ideas into projects he designs himself."],
        ["04", "Problem-solving", "Tools for facing challenges instead of avoiding them."],
        ["05", "Mindful tech use", "Telling useful use apart from idle consumption."],
        ["06", "Real projects", "Apps and games he builds, shows, and keeps improving."],
        ["07", "Future thinking", "Skills and directions that tomorrow needs."],
      ];

  const methodItems = isAr
    ? [
        ["01", "التعلم بالمشاريع", "المشروع هو المحك والوسيلة في آنٍ واحد."],
        ["02", "التفاعل المباشر", "حوار حي بين المدرب والطلاب في كل حصة."],
        ["03", "تقسيم الفئات العمرية", "كل مجموعة تتعلم بإيقاع يناسبها."],
        ["04", "التعلم بالممارسة", "التطبيق قبل النظرية حيثما أمكن."],
        ["05", "تشجيع مستمر", "تحفيز إيجابي يبني الرغبة في الاستمرار."],
        ["06", "عقلية حل المشكلات", "التركيز على «كيف نحلها» بدل الحفظ."],
        ["07", "بيئة آمنة للتجربة", "دعم الإبداع والتجربة دون قمع الخطأ."],
      ]
    : [
        ["01", "Project-based learning", "The project is both the test and the tool."],
        ["02", "Live interaction", "Direct dialogue in every session."],
        ["03", "Age grouping", "Each group learns at its own fitting pace."],
        ["04", "Learning by practice", "Hands-on work before theory where possible."],
        ["05", "Continuous encouragement", "Positive motivation that keeps the drive alive."],
        ["06", "Problem-solving mindset", "Focusing on “how do we solve it” over memorizing."],
        ["07", "A safe space to try", "Creativity and experiment, without fear of error."],
      ];

  const trackCards = [
    ["8–10", isAr ? "8 – 10 سنوات" : "8 – 10 years", isAr ? "مسار المستكشفين – Explorers" : "Explorers", isAr ? "أساسيات التفكير الحسابي، البرمجة المرئية، مفاهيم مبسطة للذكاء الاصطناعي، الاستخدام الآمن والمسؤول للتكنولوجيا، ومشاريع صغيرة ممتعة." : "Foundations of computational thinking, visual programming, simplified AI concepts, safe and responsible tech use, and small fun projects.", "explorers", "/web/assets/tech-makers-track1.webp"],
    ["11–13", isAr ? "11 – 13 سنة" : "11 – 13 years", isAr ? "مسار الصنّاع – Builders" : "Builders", isAr ? "الانتقال إلى البرمجة النصية، تنمية مهارات حل المشكلات، بناء تطبيقات وألعاب بسيطة، استخدام أدوات الذكاء الاصطناعي، ومشاريع عملية متدرجة." : "Moving into text-based programming, problem-solving skills, building simple apps and games, using AI tools, and graded practical projects.", "builders", "/web/assets/tech-makers-track2.webp"],
    ["14–16", isAr ? "14 – 16 سنة" : "14 – 16 years", isAr ? "مسار المبتكرين – Innovators" : "Innovators", isAr ? "برمجة أكثر تقدمًا، ذكاء اصطناعي تطبيقي وعلوم بيانات، مشاريع واقعية، بناء سابقة أعمال، والاستعداد للمسابقات والتخصصات المستقبلية." : "More advanced programming, applied AI and data science, real-world projects, building a portfolio, and preparation for competitions and future specializations.", "innovators", "/web/assets/tech-makers-track3.webp"],
  ];

  return `
  <section class="section wrap program-detail"><div><h2>${isAr ? "مسار تعليمي متدرّج<br>يرافق الطالب خطوة بخطوة." : "A stepped pathway<br>that walks with the student."}</h2><p class="intro-copy">${isAr ? "برنامج Tech Makers هو المسار التعليمي المتدرّج في TKA-Egypt للأطفال والناشئين من سن 8 إلى 16 سنة، صُمم ليرافق الطالب خطوة بخطوة من الأساسيات إلى بناء المشاريع والتخصصات المتقدمة مستقبلًا. ويقوم البرنامج على التعلم التفاعلي، والمشاريع العملية، وتنمية التفكير الإبداعي، وبناء الثقة والمهارات المستقبلية." : "Tech Makers is the stepped learning pathway at TKA-Egypt for children and teens aged 8 to 16. It is designed to walk with the student step by step, from the fundamentals to building projects and advanced specializations later on. The program rests on interactive learning, hands-on projects, creative thinking, and building confidence and future skills."}</p><p class="intro-copy">${isAr ? "لأننا لا نعلّم الطفل لغة برمجة فقط، بل نبني لديه عقلية تقنية متكاملة: التفكير المنطقي، وحل المشكلات، والإبداع، والثقة بالنفس، ومهارات التواصل، والاستخدام الذكي والمسؤول للذكاء الاصطناعي." : "We do not just teach a programming language. We build a complete technical mindset: logical thinking, problem-solving, creativity, self-confidence, communication skills, and smart, responsible use of AI."}</p><a class="inline-link" href="programs.html">${isAr ? "العودة إلى كل البرامج" : "Back to all programs"} <span aria-hidden="true">→</span></a></div></section>
  <section class="section program-section"><div class="wrap section-heading"><div><h2>${isAr ? "سبعة أسس نبني عليها." : "Seven foundations we build on."}</h2></div></div>${valuesGrid(featureItems)}</section>
  <section class="section wrap program-detail"><div><h2>${isAr ? "مهارات تظهر<br>داخل الحصة وخارجها." : "Skills that show up<br>in class and beyond."}</h2><p class="intro-copy">${isAr ? "والأهم أن الطالب يبدأ في الشعور بقدرته على الابتكار والتفكير وصناعة شيء خاص به، بدلًا من مجرد استهلاك التكنولوجيا." : "Above all, the student starts to feel able to invent, to think, and to make something of his own, instead of merely consuming technology."}</p></div></section>
  ${valuesGrid(impactItems)}
  <section class="section program-section"><div class="wrap section-heading"><div><h2>${isAr ? "ثلاثة مسارات تعليمية متدرجة." : "Three stepped learning tracks."}</h2></div></div><div class="program-grid wrap">${trackCards.map((card) => techMakersTrackCard(isAr, card[0], card[1], card[2], card[3], card[4], card[5])).join("")}</div><p class="wrap" style="color: var(--muted); font-size: 13px; margin-top: 20px;">${isAr ? "يُحدد قبول الطالب ومساره التعليمي بعد تقييم مبدئي لمستواه المعرفي والإدراكي." : "Admission and track placement follow an initial assessment of the student’s knowledge and cognitive level."}</p></section>
  <section class="section wrap program-detail"><div><h2>${isAr ? "منهجية واضحة<br>تضع الطالب أولًا." : "A clear methodology,<br>student first."}</h2></div></section>
  ${valuesGrid(methodItems)}
  <section class="section callout"><div class="wrap callout-inner"><h2>${isAr ? "جاهز لتبدأ رحلة Tech Makers؟" : "Ready to start the Tech Makers journey?"}</h2><a class="button button-light" href="admissions.html?program=tech-makers">${isAr ? "ابدأ التسجيل" : "Start registration"} <span aria-hidden="true">→</span></a></div></section>`;
}

function renderTechMakers(program) {
  const isAr = document.body.dataset.lang === "ar";
  return `${hero({
    eyebrow: "TKA LEARNING PATHWAY",
    title: isAr ? "صناع التكنولوجيا (Tech Makers)" : program.title,
    copy: isAr ? "نبني جيلًا يفهم التكنولوجيا، ويفكّر منطقيًا، ويستخدم الذكاء الاصطناعي بوعي وإبداع." : "We build a generation that understands technology, thinks logically, and uses AI with awareness and creativity.",
    image: heroTka,
    action: { href: "admissions.html?program=tech-makers", label: isAr ? "ابدأ التسجيل" : "Start registration" },
    className: "hero-program",
  })}${techMakersSections(isAr)}`;
}

function renderTechEnglish(program) {
  const isAr = document.body.dataset.lang === "ar";
  const outcomeList = (items) => `<ul class="te-outcomes">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  const icons = {
    speak: '<path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H9l-5 4V6z"/>',
    listen: '<path d="M4 13a8 8 0 0 1 16 0"/><rect x="3" y="13" width="4" height="6" rx="2"/><rect x="17" y="13" width="4" height="6" rx="2"/>',
    read: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/>',
    write: '<path d="M3 21l3.5-.9L20 6.6 17.4 4 3.9 17.5 3 21z"/>',
    vocab: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    briefcase: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
    flag: '<path d="M5 3v18"/><path d="M5 4h11l-2.5 4L16 12H5"/>',
  };
  const icon = (name) => `<svg class="te-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  const axesList = (axes) => `<ul class="te-axes">${axes.map((axis) => `<li>${icon(axis[0])}<div><strong>${axis[1]}</strong><span>${axis[2]}</span></div></li>`).join("")}</ul>`;
  const levels = [
    {
      title: "Level 1 — Tech English Starter",
      goal: isAr ? "الهدف العام: بناء أساس لغوي بسيط يمكّن الطالب من الفهم والتحدث في مواقف يومية وتقنية بسيطة." : "General goal: build a simple linguistic foundation enabling the student to understand and speak in simple daily and technical situations.",
      axes: isAr
        ? [["speak", "Speaking", "تقديم النفس، الهوايات، وصف الأشياء، طرح الأسئلة."], ["listen", "Listening", "محادثات بسيطة، كلمات أساسية، تدريب النطق."], ["read", "Reading", "كلمات وجمل قصيرة تقنية."], ["write", "Writing", "جمل بسيطة صحيحة."], ["vocab", "المفردات التقنية", "أساسيات التكنولوجيا، مكونات الكمبيوتر، الإنترنت، التطبيقات، الأجهزة."], ["flag", "المشروع", "تقديم وصفي قصير عن جهاز أو تطبيق."]]
        : [["speak", "Speaking", "Self-introduction, hobbies, describing things, asking and answering."], ["listen", "Listening", "Simple conversations, key words, pronunciation training."], ["read", "Reading", "Short technical words and sentences."], ["write", "Writing", "Simple correct sentences."], ["vocab", "Technical vocabulary", "Technology basics, computer components, internet, applications, devices."], ["flag", "Project", "A short descriptive presentation of a device or app."]],
      outcomes: isAr
        ? ["يقدم نفسه بثقة", "يفهم محادثات قصيرة", "يستخدم مفردات تقنية أساسية", "يتعامل مع واجهات البرامج بالإنجليزية", "يبني جملة بسيطة للتواصل"]
        : ["Introduces himself with confidence", "Understands short conversations", "Uses basic technical vocabulary", "Handles software interfaces in English", "Builds simple sentences for communication"],
    },
    {
      title: "Level 2 — Tech Explorer",
      goal: isAr ? "الهدف العام: نقل الطالب من فهم الكلمات إلى التواصل الحقيقي في مواقف يومية وتقنية." : "General goal: move the student from understanding words to real communication in daily and technical situations.",
      axes: isAr
        ? [["speak", "Speaking", "التعبير عن الرأي، شرح فكرة، وصف مشكلة، طلب المساعدة."], ["listen", "Listening", "فيديوهات قصيرة ومقاطع تقنية مبسطة."], ["read", "Reading", "نصوص قصيرة عن التكنولوجيا."], ["write", "Writing", "جمل وفقرات قصيرة."], ["vocab", "المفردات التقنية", "البرمجة، الذكاء الاصطناعي، الروبوتات، العالم الرقمي."], ["flag", "المشروع", "عرض تقديمي قصير لفكرة مشروع تقني."]]
        : [["speak", "Speaking", "Expressing opinion, explaining an idea, describing a problem, asking for help."], ["listen", "Listening", "Short videos and simplified technical clips."], ["read", "Reading", "Short texts about technology."], ["write", "Writing", "Short sentences and paragraphs."], ["vocab", "Technical vocabulary", "Programming, AI, robotics, the digital world."], ["flag", "Project", "A short English presentation of a technical project idea."]],
      outcomes: isAr
        ? ["يتحدث في مواقف يومية بثقة أكبر", "يشرح فكرة تقنية بسيطة", "يفهم محتوى تقني مبسطًا", "يزيد من ثقته أثناء الكلام"]
        : ["Speaks in daily situations with more confidence", "Explains a simple technical idea", "Understands simplified technical content", "Builds confidence while speaking"],
    },
    {
      title: "Level 3 — Future Tech Communicator",
      goal: isAr ? "الهدف العام: استخدام الإنجليزية للتعلم والتعاون داخل بيئة تقنية." : "General goal: use English to learn and collaborate within a technical environment.",
      axes: isAr
        ? [["speak", "Speaking", "عروض، مناقشات، تواصل داخل فريق."], ["listen", "Listening", "محاضرات ومقاطع تعليمية تقنية."], ["read", "Reading", "نصوص تعليمية ومقالات تقنية."], ["write", "Writing", "وصف مشروع، أفكار، رسائل بسيطة."], ["vocab", "المفردات التقنية", "الذكاء الاصطناعي، الأمن السيبراني، تطوير الويب، وظائف المستقبل."], ["flag", "المشروع", "عرض تقديمي جماعي لمشروع تقني."]]
        : [["speak", "Speaking", "Presentations, discussions, team communication."], ["listen", "Listening", "Lectures and simplified technical educational clips."], ["read", "Reading", "Educational texts and simplified technical articles."], ["write", "Writing", "Project description, ideas, simple messages."], ["vocab", "Technical vocabulary", "AI, cybersecurity, web development, future jobs."], ["flag", "Project", "A group English presentation of a technical project."]],
      outcomes: isAr
        ? ["يتحدث بطلاقة أفضل", "يشرح مشاريع تقنية", "يفهم المحتوى التعليمي الإنجليزي", "يشارك في نقاشات بسيطة"]
        : ["Speaks with better fluency", "Explains technical projects", "Understands English educational content", "Joins simple discussions"],
    },
    {
      title: "Level 4 — Tech Professional",
      goal: isAr ? "الهدف العام: تجهيز الطالب لاستخدام الإنجليزية في الدراسة والمستقبل التقني والمهني." : "General goal: prepare the student to use English in study and the technical/professional future.",
      axes: isAr
        ? [["speak", "Speaking", "عروض، مناقشات حل مشكلات، مناظرات."], ["listen", "Listening", "محاضرات، مقابلات، محتوى تقني متقدم."], ["read", "Reading", "مقالات تقنية، أدوات الذكاء الاصطناعي."], ["write", "Writing", "سيرة ذاتية، رسائل بريد، شرح أفكار ومشاريع."], ["briefcase", "الإنجليزية المهنية", "مهارات المقابلات، البريد الإلكتروني، السيرة الذاتية."], ["flag", "المشروع النهائي", "عرض تقني متكامل (فكرة + مشروع + شرح)."]]
        : [["speak", "Speaking", "Presentations, problem-solving discussions, debates."], ["listen", "Listening", "Lectures, interviews, advanced technical content."], ["read", "Reading", "Technical articles, AI tools."], ["write", "Writing", "Simple CV, emails, explaining ideas and projects."], ["briefcase", "Professional English", "Interview skills, email communication, CV writing."], ["flag", "Final project", "An integrated technical presentation (idea + project + explanation)."]],
      outcomes: isAr
        ? ["يتحدث بثقة في سياقات مهنية", "يتعلم من مصادر تقنية أجنبية", "يفهم مصطلحات البرمجة والذكاء الاصطناعي", "يقدم أفكاره ومشاريعه بالإنجليزية", "يمتلك أساسًا قويًا للمستقبل التقني"]
        : ["Speaks with confidence in professional contexts", "Learns from foreign technical sources", "Understands programming and AI terminology", "Presents ideas and projects in English", "Holds a strong foundation for the technical future"],
    },
  ];
  const stageImages = [
    "/web/assets/tech-english-stage1.webp",
    "/web/assets/tech-english-stage2.webp",
    "/web/assets/tech-english-stage3.webp",
    "/web/assets/tech-english-stage4.webp"
  ];
  const panels = levels.map((level, index) => `
    <article class="te-journey-panel">
      <div class="te-slide-text">
        <span class="te-step-num">0${index + 1}</span>
        <p class="te-goal">${level.goal}</p>
        ${axesList(level.axes)}
      </div>
      <div class="te-slide-visual">
        <img src="${stageImages[index] || "/web/assets/tech-english-hero.webp"}" alt="${isAr ? "طلاب يتعلمون الإنجليزية التقنية في TKA Egypt" : "Students learning technical English at TKA Egypt"}" loading="lazy">
        ${outcomeList(level.outcomes)}
      </div>
    </article>`).join("");
  const facts = (isAr
    ? [["12 شهرًا", "مدة البرنامج"], ["4 مستويات", "من A1 إلى B2"], ["3 شهور", "لكل مستوى"]]
    : [["12 months", "Program length"], ["4 levels", "A1 to B2"], ["3 months", "Per level"]]
  ).map((fact) => `<div><strong>${fact[0]}</strong><span>${fact[1]}</span></div>`).join("");
  const assessment = (isAr
    ? [["تقييم القبول", "تقييم مبدئي لتحديد المستوى اللغوي المناسب."], ["تقييم داخل المستوى", "متابعة مستمرة عبر الأنشطة والمشروعات."], ["تقييم نهاية المستوى", "اختبار ومشروع لتحديد جاهزية الطالب للانتقال."], ["شروط الانتقال", "اجتياز تقييم نهاية المستوى والالتزام بالحضور."]]
    : [["Admission assessment", "An initial assessment to determine the appropriate level."], ["In-level assessment", "Continuous follow-up through activities and projects."], ["End-of-level assessment", "A test and a project to confirm readiness to progress."], ["Progression conditions", "Passing the end-of-level assessment and attendance commitment."]]
  ).map((item) => `<article><h3>${item[0]}</h3><p>${item[1]}</p></article>`).join("");
  const tlStations = levels.map((level, i) => {
    const short = level.title.split(" — ").slice(1).join(" — ") || level.title;
    return `<button type="button" class="te-tl-station${i === 0 ? " is-active" : ""}" aria-pressed="${i === 0}"><span class="te-tl-dot" aria-hidden="true"></span><span class="te-tl-num">0${i + 1}</span><span class="te-tl-name">${short}</span><span class="te-tl-cefr">${["A1", "A2", "B1", "B2"][i]}</span></button>`;
  }).join("");
  const tlPanels = levels.map((level, i) => `<article class="te-tl-panel${i === 0 ? " is-active" : ""}"><h3>${level.title}</h3><p>${level.goal}</p><p class="te-tl-meta"><strong>${isAr ? "3 شهور" : "3 months"}</strong> ${level.outcomes.slice(0, 2).join(" · ")}</p></article>`).join("");
  const journeyMap = `<section class="section wrap" aria-label="${isAr ? "خريطة الرحلة" : "Journey map"}"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "خريطة الرحلة" : "JOURNEY MAP"}</p><div class="te-tl"><div class="te-tl-rail" aria-hidden="true"><span class="te-tl-fill" style="width:0%"></span></div><div class="te-tl-stations">${tlStations}</div><div class="te-tl-panels" aria-live="polite">${tlPanels}</div></div></section>`;
  return `${hero({
    eyebrow: "TKA LEARNING PATHWAY",
    title: isAr ? "رحلة الإنجليزية التقنية (Tech English Journey)" : program.title,
    copy: isAr ? "English for Future Technology — برنامج متكامل لبناء الإنجليزية التقنية: 12 شهرًا / 4 مستويات / 3 شهور لكل مستوى." : "English for Future Technology — an integrated program to build technical English: 12 months / 4 levels / 3 months per level.",
    image: heroTka,
    action: { href: "admissions.html?program=tech-english", label: isAr ? "ابدأ التسجيل" : "Start registration" },
    className: "hero-program",
  })}
  <section class="section wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "عن البرنامج" : "ABOUT THE PROGRAM"}</p><h2>${isAr ? "برنامج لغوي متخصص<br>يجسر بين الإنجليزية والتكنولوجيا." : "A specialized language program<br>bridging English and technology."}</h2><p class="intro-copy">${isAr ? "Tech English Journey هو برنامج لغوي متخصص يجمع بين تعلم اللغة الإنجليزية والتأهيل التقني، ويصمم ليمنح الطالب أساسًا لغويًا قويًا موظفًا في مجال التكنولوجيا والبرمجة والذكاء الاصطناعي. ينتقل الطالب خلال البرنامج من مستوى A1 إلى B2 وفق الإطار الأوروبي المرجعي للغات (CEFR)." : "Tech English Journey is a specialized language program combining English learning with technical qualification, designed to give the student a strong linguistic foundation applied in technology, programming, and artificial intelligence. The student progresses from A1 to B2 per the CEFR framework."}</p><p class="intro-copy">${isAr ? "الفئة المستهدفة: الطلاب والشباب المهتمون بالتكنولوجيا والراغبون في تطوير إنجليزية تقنية تؤهلهم للدراسة والمشروعات وسوق العمل المستقبلي. المتطلب المسبق: يخضع المتقدم لتقييم مبدئي لتحديد مستواه اللغوي، ويُحدد المستوى المناسب للالتحاق بناءً على نتيجة التقييم." : "Target audience: students and youth interested in technology who wish to develop technical English qualifying them for study, projects, and the future job market. Prerequisite: the applicant undergoes an initial assessment to determine their linguistic level, and the appropriate level is set based on the result."}</p><div class="te-facts">${facts}</div><a class="inline-link" href="programs.html">${isAr ? "العودة إلى كل البرامج" : "Back to all programs"} <span aria-hidden="true">→</span></a></section>
  ${journeyMap}
  <section class="te-journey" aria-label="${isAr ? "تعرّف على الرحلة" : "Meet the journey"}">
    <div class="te-pin-sticky">
      <div class="wrap te-journey-head">
        <div><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "تعرّف على الرحلة" : "MEET THE JOURNEY"}</p><h2>${isAr ? "أربع محطات.<br>رحلة واحدة من A1 إلى B2." : "Four stops.<br>One journey from A1 to B2."}</h2></div>
        <div class="te-journey-nav"><button type="button" class="te-nav-btn" data-te-nav="prev" aria-label="${isAr ? "المحطة السابقة" : "Previous stop"}">${isAr ? "→" : "←"}</button><button type="button" class="te-nav-btn" data-te-nav="next" aria-label="${isAr ? "المحطة التالية" : "Next stop"}">${isAr ? "←" : "→"}</button></div>
      </div>
      <div class="wrap te-journey-viewport">
        <div class="te-journey-track">${panels}</div>
      </div>
    </div>
  </section>
  <section class="section wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "المخرجات النهائية" : "FINAL OUTCOMES"}</p><h2 class="te-list-heading">${isAr ? "بنهاية الرحلة يكون الطالب قادرًا على…" : "By the end of the journey the student can…"}</h2>${outcomeList(isAr
    ? ["التحدث بثقة في المواقف اليومية والتقنية", "التعلم من مصادر تقنية أجنبية", "فهم مصطلحات البرمجة والذكاء الاصطناعي", "تقديم أفكاره ومشاريعه بالإنجليزية", "امتلاك أساس لغوي وتقني قوي للمستقبل"]
    : ["Speak with confidence in daily and technical situations", "Learn from foreign technical sources", "Understand programming and AI terminology", "Present ideas and projects in English", "Hold a strong linguistic and technical foundation for the future"])}</section>
  <section class="section te-alt"><div class="wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "آلية التقييم والانتقال" : "ASSESSMENT AND PROGRESSION"}</p><h2>${isAr ? "تقييم واضح<br>وانتقال مدروس." : "Clear assessment<br>and considered progression."}</h2><div class="te-grid">${assessment}</div></div></section>
  <section class="section callout"><div class="wrap callout-inner"><p class="eyebrow"><span></span> ${isAr ? "الخطوة التالية" : "NEXT STEP"}</p><h2>${isAr ? "جاهز لتبدأ رحلة Tech English Journey؟" : "Ready to start the Tech English Journey?"}</h2><p>${isAr ? "ابدأ بتسجيلك وسنحدد مستواك اللغوي من خلال تقييم مبدئي." : "Start your registration and we will determine your language level through an initial assessment."}</p><a class="button button-light" href="admissions.html?program=tech-english">${isAr ? "ابدأ التسجيل" : "Start registration"} <span aria-hidden="true">→</span></a></div></section>`;
}

// Tech English journey behavior: panels arrive as they enter view, and on
// wide screens (with motion allowed) the section pins while vertical scroll
// drives the track horizontally. Without JS or on small screens the track
// stays a native horizontal scroll-snap strip, so content is always reachable.
function initTechEnglishEffects() {
  const journey = document.querySelector(".te-journey");
  if (!journey) return;
  const track = journey.querySelector(".te-journey-track");
  const panels = journey.querySelectorAll(".te-journey-panel");
  const stickyEl = journey.querySelector(".te-pin-sticky");
  const viewport = journey.querySelector(".te-journey-viewport") || track.parentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  if (!track || !panels.length) return;

  // Section-level arrival reveal (per-card reveals would fight the deck).
  if (!reduceMotion.matches && "IntersectionObserver" in window && stickyEl) {
    stickyEl.classList.add("te-pending");
    const reveal = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("te-arrived");
      reveal.unobserve(entry.target);
    }), { threshold: 0.15 });
    reveal.observe(stickyEl);
  }

  // Arrow-driven deck (.te-slider): one full card per click, step measured
  // in px so the card width matches the viewport exactly; sign follows direction.
  journey.classList.add("te-slider");
  let index = 0;
  const rtl = () => getComputedStyle(track).direction === "rtl";
  const measureStep = () => (viewport ? viewport.clientWidth : (panels[0] ? panels[0].offsetWidth : 0));
  const apply = () => {
    track.style.transform = `translateX(${(rtl() ? 1 : -1) * index * measureStep()}px)`;
    journey.querySelectorAll("[data-te-nav]").forEach((button) => {
      button.disabled = button.dataset.teNav === "next" ? index === panels.length - 1 : index === 0;
    });
  };
  journey.querySelectorAll("[data-te-nav]").forEach((button) => button.addEventListener("click", () => {
    const delta = button.dataset.teNav === "next" ? 1 : -1;
    index = Math.min(panels.length - 1, Math.max(0, index + delta));
    apply();
  }));
  addEventListener("resize", apply);
  apply();

  // Journey map: click a station -> fill + summary crossfade.
  const tl = document.querySelector(".te-tl");
  if (tl) {
    const tlStations = Array.from(tl.querySelectorAll(".te-tl-station"));
    const tlPanels = Array.from(tl.querySelectorAll(".te-tl-panel"));
    const tlFill = tl.querySelector(".te-tl-fill");
    const setTl = (i) => {
      tlStations.forEach((station, j) => {
        station.classList.toggle("is-active", j === i);
        station.setAttribute("aria-pressed", j === i ? "true" : "false");
      });
      tlPanels.forEach((panel, j) => panel.classList.toggle("is-active", j === i));
      if (tlFill) tlFill.style.width = (tlStations.length > 1 ? (i / (tlStations.length - 1)) * 100 : 100) + "%";
    };
    tlStations.forEach((station, i) => station.addEventListener("click", () => setTl(i)));
  }
}

function renderProgram(program) {
  if (program.id === "tech-makers") return renderTechMakers(program);
  if (program.id === "tech-english") return renderTechEnglish(program);
  return `${hero({ eyebrow: "TKA LEARNING PATHWAY", title: program.title, copy: program.summary, image: heroTka, action: { href: "admissions.html?program=" + program.id, label: "Start registration" }, className: "hero-program" })}
    <section class="section wrap program-detail"><p class="eyebrow eyebrow-blue"><span></span> ABOUT THIS PATHWAY</p><div><h2>Learning through practice.</h2><p class="intro-copy">This page introduces the ${program.title} pathway. Course content, eligibility, schedules, and other details will be published here when approved by TKA Egypt.</p><a class="inline-link" href="programs.html">Back to all programs <span aria-hidden="true">→</span></a></div></section>`;
}

function renderLogin() {
  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> TKA EGYPT ACCOUNT</p><h1>Login</h1><p>Sign-in is shared across TKA Egypt user roles.</p></div></section>
    <section class="section wrap form-layout login-layout"><div><p class="eyebrow eyebrow-blue"><span></span> YOUR LEARNING SPACE</p><h2>Welcome back.</h2><p class="intro-copy">Authentication is not connected in this preview. No credentials are collected or transmitted.</p></div><form class="panel-form" data-preview-form><label>Email<input type="email" name="email" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button class="button button-blue" type="submit">Login</button><p class="form-message" role="status" aria-live="polite"></p><p class="form-footnote">Need to register for a course? <a href="admissions.html">Visit admissions</a>.</p></form></section>`;
}

function renderPrivacy() {
  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> TKA EGYPT</p><h1>Privacy</h1><p>Privacy information for this project is pending review and approval by TKA Egypt.</p></div></section><section class="section wrap"><p class="notice">This is a design preview and does not collect or store personal information. An approved privacy notice must be published before production data collection begins.</p><a class="inline-link" href="index.html">Return home <span aria-hidden="true">→</span></a></section>`;
}

const contentByPage = {
  home: renderHome,
  about: renderAbout,
  programs: renderPrograms,
  admissions: renderAdmissions,
  certificate: renderCertificate,
  login: renderLogin,
  privacy: renderPrivacy,
};

function renderFooter() {
  const pageLang = document.body.dataset.lang === 'ar' ? 'ar' : 'en';
  const pageFile = (location.pathname.split('/').pop() || 'index.html');
  const isArabicPage = pageLang === 'ar';
  const counterpart = isArabicPage
    ? (pageFile === 'index.html' ? '/' : (pageFile === 'about.html' ? '/about' : '/web/' + pageFile))
    : (pageFile === 'index.html' ? '/web/ar/index.html' : (pageFile === 'about.html' ? '/web/ar/about.html' : '/web/ar/' + pageFile));
  const switcherLabel = isArabicPage ? 'English' : 'العربية';
  const switcherHref = isArabicPage
    ? (pageFile === 'index.html' ? '/' : (pageFile === 'about.html' ? '/about' : '/web/' + pageFile))
    : (pageFile === 'index.html' ? '/web/ar/index.html' : (pageFile === 'about.html' ? '/web/ar/about.html' : '/web/ar/' + pageFile));
  footerRoot.innerHTML = `<div class="home-footer-frame"><footer class="site-footer"><div class="wrap footer-main"><div class="footer-brand"><a href="/" aria-label="TKA Egypt home"><img src="${assetBase}assets/logo-white-header.webp" alt="TKA Egypt"></a><p>Learn, make, grow.</p></div><div class="footer-links"><div><p class="footer-label">EXPLORE</p><a href="/">Home</a><a href="/about">About us</a><a href="/web/programs.html">Programs</a></div><div><p class="footer-label">QUICK LINKS</p><a href="/web/admissions.html">Admissions</a><a href="/web/certificate.html">Certificate</a><a href="/web/login.html">Login</a></div></div></div><div class="wrap footer-bottom"><span>© ${new Date().getFullYear()} TKA Egypt</span><span>Learning with purpose. Building what’s next.</span><a href="/web/privacy.html">Privacy</a><a class="lang-switch" href="${switcherHref}" hreflang="${isArabicPage ? 'en' : 'ar'}">${switcherLabel}</a></div></footer></div>`;
}

function initInteractions() {
  const menuButton = document.querySelector(".menu-toggle");
  const navigation = document.querySelector(".primary-nav");
  menuButton?.addEventListener("click", () => {
    const expanded = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!expanded));
    navigation?.classList.toggle("open", !expanded);
  });
  document.querySelectorAll(".dropdown-trigger").forEach((trigger) => trigger.addEventListener("click", () => {
    const dropdown = trigger.closest(".nav-dropdown");
    const expanded = trigger.getAttribute("aria-expanded") === "true";
    trigger.setAttribute("aria-expanded", String(!expanded));
    dropdown?.classList.toggle("open", !expanded);
  }));
  document.addEventListener("click", (event) => document.querySelectorAll(".nav-dropdown.open").forEach((dropdown) => {
    if (!dropdown.contains(event.target)) {
      dropdown.classList.remove("open");
      dropdown.querySelector(".dropdown-trigger")?.setAttribute("aria-expanded", "false");
    }
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    navigation?.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
    document.querySelectorAll(".nav-dropdown.open").forEach((dropdown) => {
      dropdown.classList.remove("open");
      dropdown.querySelector(".dropdown-trigger")?.setAttribute("aria-expanded", "false");
    });
  });
  navigation?.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
    navigation.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
  }));
  document.querySelectorAll("[data-preview-form]").forEach((form) => form.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = form.querySelector(".form-message");
    if (message) message.textContent = "Preview only — this form is not connected and no information was sent.";
  }));
}

renderHeader();
renderFooter();
pageRoot.id = "main";
pageRoot.innerHTML = (contentByPage[pageId] || (() => renderProgram(programs.find((program) => program.id === pageId) || programs[0])))();
initInteractions();
initAdmissionsStepper();
initTechEnglishEffects();
