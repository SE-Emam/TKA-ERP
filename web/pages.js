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
  const logo = assetBase + "assets/logo-blue-header.png";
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
    image: "/web/assets/hero-tka.png",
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
    image: "/web/assets/about-hero.png",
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
  "digitalization": [12, 25],
  "free-courses": [8, 99]
};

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
    program: isAr ? "اختر البرنامج الدراسي" : "Select Program",
    chooseCourse: isAr ? "اختر برنامجًا..." : "Choose a program...",
    submit: isAr ? "إرسال طلب الالتحاق" : "Submit Application",
    ageNotePrefix: isAr ? "عُمر الطالب المحسوب: " : "Computed student age: ",
    ageNoteSuffix: isAr ? " سنة — تُعرض فقط الكورسات المناسبة لهذه الفئة العمرية." : " — only age-eligible courses are listed.",
    emptyNoCoursesMatch: isAr ? "لا توجد كورسات مناسبة لعمرك حاليًا" : "No courses match your age yet",
    submitting: isAr ? "جارٍ الإرسال…" : "Submitting…",
    submitted: isAr ? "تم استلام الطلب" : "Application received",
    demoNote: isAr
      ? "هذه المعاينة لا ترسل بياناتك — التطبيق الموزون يعمل عبر حسابك بعد تفعيله بالأكاديمية."
      : "This preview does not send your data — the live registration runs through your academy-activated account."
  };

  const courseOptions = programs
    .map((program) => {
      const [minA, maxA] = PROGRAM_AGE[program.id] || [8, 99];
      const ageText = isAr ? `من ${minA} إلى ${maxA} سنة` : `ages ${minA}–${maxA}`;
      return `<option value="${program.id}"${selected === program.id ? " selected" : ""} data-min-age="${minA}" data-max-age="${maxA}">${program.title} (${ageText})</option>`;
    })
    .join("");

  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> ${t.eyebrow}</p><h1>${t.h1}</h1><p>${t.intro}</p></div></section>
    <section class="section wrap form-layout"><div><p class="eyebrow eyebrow-blue"><span></span> ${t.eyebrowBlue}</p><h2>${t.h2}</h2><p class="intro-copy">${t.introCopy}</p><p class="notice">${t.notice}</p></div>
      <form class="panel-form" data-preview-form autoComplete="off">
        <div style="${grid}">
          <label>${t.studentName}<input type="text" name="student-name" required autoComplete="name" pattern="[A-Za-z\s'\-]+" placeholder="${t.studentNamePlaceholder}"></label>
          <label>${t.dob}<input type="date" name="dob" required></label>
        </div>
        <div style="${grid}">
          <label>${t.country}<select name="country" required>${COUNTRIES.map((c) => `<option value="${c.value}">${isAr ? c.ar : c.en}</option>`).join("")}</select></label>
          <label>${t.email}<input type="email" name="email" required autoComplete="email"></label>
        </div>
        <label>${t.address}<input type="text" name="address" required autoComplete="street-address" placeholder="${t.addressPlaceholder}"></label>
        <div style="${grid}">
          <label>${t.guardianPhone}<input type="tel" name="guardian-phone" required inputMode="tel" placeholder="${t.guardianPhonePlaceholder}"></label>
          <label>${t.whatsapp}<input type="tel" name="whatsapp" required inputMode="tel" placeholder="${t.whatsappPlaceholder}"></label>
        </div>
        <label>${t.nationalId}<input type="text" name="national-id" required inputMode="numeric" pattern="[0-9]{14}" maxLength="14" placeholder="29901011234567" autoComplete="off"></label>
        <label>${t.program}<select name="program" required><option value="" disabled${selected === "" ? " selected" : ""}>${t.chooseCourse}</option>${courseOptions}</select></label>
        <p class="form-footnote" id="age-note" role="status" aria-live="polite" data-prefix="${t.ageNotePrefix}" data-suffix="${t.ageNoteSuffix}" data-empty="${t.emptyNoCoursesMatch}"></p>
        <p class="form-footnote">${t.demoNote}</p>
        <button class="button button-blue" type="submit">${t.submit} <span aria-hidden="true">→</span></button>
        <p class="form-message" role="status" aria-live="polite"></p>
      </form>
    </section>
    <script>
      (function() {
        const dob = document.querySelector('input[name="dob"]');
        const programSelect = document.querySelector('select[name="program"]');
        const note = document.getElementById('age-note');
        if (!dob || !programSelect || !note) return;
        const prefix = note.dataset.prefix;
        const suffix = note.dataset.suffix;
        const emptyMsg = note.dataset.empty;
        function computeAge(iso) {
          if (!iso) return null;
          const dobD = new Date(iso);
          if (isNaN(dobD)) return null;
          const today = new Date();
          let age = today.getFullYear() - dobD.getFullYear();
          const m = today.getMonth() - dobD.getMonth();
          if (m < 0 || (m === 0 && today.getDate() < dobD.getDate())) age -= 1;
          return age;
        }
        function applyFilter() {
          const age = computeAge(dob.value);
          let visible = 0;
          Array.from(programSelect.options).forEach(function(option) {
            if (!option.value) { option.hidden = false; return; }
            const min = Number(option.dataset.minAge);
            const max = Number(option.dataset.maxAge);
            const ok = age === null || (age >= min && age <= max);
            option.hidden = !ok;
            if (ok) visible += 1;
          });
          if (age === null) {
            note.textContent = '';
          } else {
            note.textContent = emptyMsg && visible === 0 ? emptyMsg : prefix + age + suffix;
          }
        }
        dob.addEventListener('input', applyFilter);
        dob.addEventListener('change', applyFilter);
        applyFilter();
      })();
    </script>`;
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
function techMakersTrackCard(isAr, mark, ages, title, focus, track) {
  return `<article class="program-card"><div class="program-mark" aria-hidden="true">${mark}</div><h2>${title}</h2><p class="track-ages">${ages}</p><p>${focus}</p><a class="inline-link" href="admissions.html?program=tech-makers&track=${track}">${isAr ? "اكتشف المسار" : "Discover this track"} <span aria-hidden="true">→</span></a></article>`;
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
    ["8–10", isAr ? "8 – 10 سنوات" : "8 – 10 years", isAr ? "مسار المستكشفين – Explorers" : "Explorers", isAr ? "أساسيات التفكير الحسابي، البرمجة المرئية، مفاهيم مبسطة للذكاء الاصطناعي، الاستخدام الآمن والمسؤول للتكنولوجيا، ومشاريع صغيرة ممتعة." : "Foundations of computational thinking, visual programming, simplified AI concepts, safe and responsible tech use, and small fun projects.", "explorers"],
    ["11–13", isAr ? "11 – 13 سنة" : "11 – 13 years", isAr ? "مسار الصنّاع – Builders" : "Builders", isAr ? "الانتقال إلى البرمجة النصية، تنمية مهارات حل المشكلات، بناء تطبيقات وألعاب بسيطة، استخدام أدوات الذكاء الاصطناعي، ومشاريع عملية متدرجة." : "Moving into text-based programming, problem-solving skills, building simple apps and games, using AI tools, and graded practical projects.", "builders"],
    ["14–16", isAr ? "14 – 16 سنة" : "14 – 16 years", isAr ? "مسار المبتكرين – Innovators" : "Innovators", isAr ? "برمجة أكثر تقدمًا، ذكاء اصطناعي تطبيقي وعلوم بيانات، مشاريع واقعية، بناء سابقة أعمال، والاستعداد للمسابقات والتخصصات المستقبلية." : "More advanced programming, applied AI and data science, real-world projects, building a portfolio, and preparation for competitions and future specializations.", "innovators"],
  ];

  return `
  <section class="section wrap program-detail"><div><h2>${isAr ? "مسار تعليمي متدرّج<br>يرافق الطالب خطوة بخطوة." : "A stepped pathway<br>that walks with the student."}</h2><p class="intro-copy">${isAr ? "برنامج Tech Makers هو المسار التعليمي المتدرّج في TKA-Egypt للأطفال والناشئين من سن 8 إلى 16 سنة، صُمم ليرافق الطالب خطوة بخطوة من الأساسيات إلى بناء المشاريع والتخصصات المتقدمة مستقبلًا. ويقوم البرنامج على التعلم التفاعلي، والمشاريع العملية، وتنمية التفكير الإبداعي، وبناء الثقة والمهارات المستقبلية." : "Tech Makers is the stepped learning pathway at TKA-Egypt for children and teens aged 8 to 16. It is designed to walk with the student step by step, from the fundamentals to building projects and advanced specializations later on. The program rests on interactive learning, hands-on projects, creative thinking, and building confidence and future skills."}</p><p class="intro-copy">${isAr ? "لأننا لا نعلّم الطفل لغة برمجة فقط، بل نبني لديه عقلية تقنية متكاملة: التفكير المنطقي، وحل المشكلات، والإبداع، والثقة بالنفس، ومهارات التواصل، والاستخدام الذكي والمسؤول للذكاء الاصطناعي." : "We do not just teach a programming language. We build a complete technical mindset: logical thinking, problem-solving, creativity, self-confidence, communication skills, and smart, responsible use of AI."}</p><a class="inline-link" href="programs.html">${isAr ? "العودة إلى كل البرامج" : "Back to all programs"} <span aria-hidden="true">→</span></a></div></section>
  <section class="section program-section"><div class="wrap section-heading"><div><h2>${isAr ? "سبعة أسس نبني عليها." : "Seven foundations we build on."}</h2></div></div>${valuesGrid(featureItems)}</section>
  <section class="section wrap program-detail"><div><h2>${isAr ? "مهارات تظهر<br>داخل الحصة وخارجها." : "Skills that show up<br>in class and beyond."}</h2><p class="intro-copy">${isAr ? "والأهم أن الطالب يبدأ في الشعور بقدرته على الابتكار والتفكير وصناعة شيء خاص به، بدلًا من مجرد استهلاك التكنولوجيا." : "Above all, the student starts to feel able to invent, to think, and to make something of his own, instead of merely consuming technology."}</p></div></section>
  ${valuesGrid(impactItems)}
  <section class="section program-section"><div class="wrap section-heading"><div><h2>${isAr ? "ثلاثة مسارات تعليمية متدرجة." : "Three stepped learning tracks."}</h2></div></div><div class="program-grid wrap">${trackCards.map((card) => techMakersTrackCard(isAr, card[0], card[1], card[2], card[3], card[4])).join("")}</div><p class="wrap" style="color: var(--muted); font-size: 13px; margin-top: 20px;">${isAr ? "يُحدد قبول الطالب ومساره التعليمي بعد تقييم مبدئي لمستواه المعرفي والإدراكي." : "Admission and track placement follow an initial assessment of the student’s knowledge and cognitive level."}</p></section>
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
    image: "/web/assets/hero-tka.png",
    action: { href: "admissions.html?program=tech-makers", label: isAr ? "ابدأ التسجيل" : "Start registration" },
    className: "hero-program",
  })}${techMakersSections(isAr)}`;
}

function renderTechEnglish(program) {
  const isAr = document.body.dataset.lang === "ar";
  const outcomeList = (items) => `<ul class="te-outcomes">${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  const levels = [
    {
      title: "Level 1 — Tech English Starter",
      cefr: "A1 Beginner",
      goal: isAr ? "الهدف العام: بناء أساس لغوي بسيط يمكّن الطالب من الفهم والتحدث في مواقف يومية وتقنية بسيطة." : "General goal: build a simple linguistic foundation enabling the student to understand and speak in simple daily and technical situations.",
      detail: isAr ? "المحاور: Speaking (تقديم النفس، الهوايات، وصف الأشياء، طرح الأسئلة) · Listening (محادثات بسيطة، كلمات أساسية، تدريب النطق) · Reading (كلمات وجمل قصيرة تقنية) · Writing (جمل بسيطة صحيحة). المفردات التقنية: أساسيات التكنولوجيا، مكونات الكمبيوتر، الإنترنت، التطبيقات، الأجهزة. المشروع: تقديم وصفي قصير عن جهاز أو تطبيق." : "Axes: Speaking (self-introduction, hobbies, describing things, asking/answering) · Listening (simple conversations, key words, pronunciation training) · Reading (short technical words and sentences) · Writing (simple correct sentences). Technical vocabulary: technology basics, computer components, internet, applications, devices. Project: a short descriptive presentation of a device or app.",
      outcomes: isAr
        ? ["يقدم نفسه بثقة", "يفهم محادثات قصيرة", "يستخدم مفردات تقنية أساسية", "يتعامل مع واجهات البرامج بالإنجليزية", "يبني جملة بسيطة للتواصل"]
        : ["Introduces himself with confidence", "Understands short conversations", "Uses basic technical vocabulary", "Handles software interfaces in English", "Builds simple sentences for communication"],
    },
    {
      title: "Level 2 — Tech Explorer",
      cefr: "A2 Elementary",
      goal: isAr ? "الهدف العام: نقل الطالب من فهم الكلمات إلى التواصل الحقيقي في مواقف يومية وتقنية." : "General goal: move the student from understanding words to real communication in daily and technical situations.",
      detail: isAr ? "المحاور: Speaking (التعبير عن الرأي، شرح فكرة، وصف مشكلة، طلب المساعدة) · Listening (فيديوهات قصيرة ومقاطع تقنية مبسطة) · Reading (نصوص قصيرة عن التكنولوجيا) · Writing (جمل وفقرات قصيرة). المفردات التقنية: البرمجة، الذكاء الاصطناعي، الروبوتات، العالم الرقمي. المشروع: عرض تقديمي قصير لفكرة مشروع تقني." : "Axes: Speaking (expressing opinion, explaining an idea, describing a problem, asking for help) · Listening (short videos and simplified technical clips) · Reading (short texts about technology) · Writing (short sentences and paragraphs). Technical vocabulary: programming, AI, robotics, the digital world. Project: a short English presentation of a technical project idea.",
      outcomes: isAr
        ? ["يتحدث في مواقف يومية بثقة أكبر", "يشرح فكرة تقنية بسيطة", "يفهم محتوى تقني مبسطًا", "يزيد من ثقته أثناء الكلام"]
        : ["Speaks in daily situations with more confidence", "Explains a simple technical idea", "Understands simplified technical content", "Builds confidence while speaking"],
    },
    {
      title: "Level 3 — Future Tech Communicator",
      cefr: "B1 Intermediate",
      goal: isAr ? "الهدف العام: استخدام الإنجليزية للتعلم والتعاون داخل بيئة تقنية." : "General goal: use English to learn and collaborate within a technical environment.",
      detail: isAr ? "المحاور: Speaking (عروض، مناقشات، تواصل داخل فريق) · Listening (محاضرات ومقاطع تعليمية تقنية) · Reading (نصوص تعليمية ومقالات تقنية) · Writing (وصف مشروع، أفكار، رسائل بسيطة). المفردات التقنية: الذكاء الاصطناعي، الأمن السيبراني، تطوير الويب، وظائف المستقبل. المشروع: عرض تقديمي جماعي لمشروع تقني." : "Axes: Speaking (presentations, discussions, team communication) · Listening (lectures and simplified technical educational clips) · Reading (educational texts and simplified technical articles) · Writing (project description, ideas, simple messages). Technical vocabulary: AI, cybersecurity, web development, future jobs. Project: a group English presentation of a technical project.",
      outcomes: isAr
        ? ["يتحدث بطلاقة أفضل", "يشرح مشاريع تقنية", "يفهم المحتوى التعليمي الإنجليزي", "يشارك في نقاشات بسيطة"]
        : ["Speaks with better fluency", "Explains technical projects", "Understands English educational content", "Joins simple discussions"],
    },
    {
      title: "Level 4 — Tech Professional",
      cefr: "B2 Upper-Intermediate",
      goal: isAr ? "الهدف العام: تجهيز الطالب لاستخدام الإنجليزية في الدراسة والمستقبل التقني والمهني." : "General goal: prepare the student to use English in study and the technical/professional future.",
      detail: isAr ? "المحاور: Speaking (عروض، مناقشات حل مشكلات، مناظرات) · Listening (محاضرات، مقابلات، محتوى تقني متقدم) · Reading (مقالات تقنية، أدوات الذكاء الاصطناعي) · Writing (سيرة ذاتية، رسائل بريد، شرح أفكار ومشاريع). الإنجليزية المهنية: مهارات المقابلات، البريد الإلكتروني، السيرة الذاتية. المشروع النهائي: عرض تقني متكامل (فكرة + مشروع + شرح)." : "Axes: Speaking (presentations, problem-solving discussions, debates) · Listening (lectures, interviews, advanced technical content) · Reading (technical articles, AI tools) · Writing (simple CV, emails, explaining ideas and projects). Professional English: interview skills, email communication, CV writing. Final project: an integrated technical presentation (idea + project + explanation).",
      outcomes: isAr
        ? ["يتحدث بثقة في سياقات مهنية", "يتعلم من مصادر تقنية أجنبية", "يفهم مصطلحات البرمجة والذكاء الاصطناعي", "يقدم أفكاره ومشاريعه بالإنجليزية", "يمتلك أساسًا قويًا للمستقبل التقني"]
        : ["Speaks with confidence in professional contexts", "Learns from foreign technical sources", "Understands programming and AI terminology", "Presents ideas and projects in English", "Holds a strong foundation for the technical future"],
    },
  ];
  const journey = levels.map((level, index) => `
  <section class="te-step te-step-${index + 1}${index % 2 ? " te-alt" : ""}">
    <div class="wrap te-step-inner">
      <div class="te-step-rail"><span class="te-step-num">0${index + 1}</span><span class="te-step-meta">${level.cefr}</span><span class="te-step-meta">${isAr ? "3 شهور" : "3 months"}</span></div>
      <div class="te-step-body"><h2>${level.title}</h2><p class="te-goal">${level.goal}</p><p class="te-detail">${level.detail}</p>${outcomeList(level.outcomes)}</div>
    </div>
  </section>`).join("");
  const facts = (isAr
    ? [["12 شهرًا", "مدة البرنامج"], ["4 مستويات", "من A1 إلى B2"], ["3 شهور", "لكل مستوى"]]
    : [["12 months", "Program length"], ["4 levels", "A1 to B2"], ["3 months", "Per level"]]
  ).map((fact) => `<div><strong>${fact[0]}</strong><span>${fact[1]}</span></div>`).join("");
  const assessment = (isAr
    ? [["تقييم القبول", "تقييم مبدئي لتحديد المستوى اللغوي المناسب."], ["تقييم داخل المستوى", "متابعة مستمرة عبر الأنشطة والمشروعات."], ["تقييم نهاية المستوى", "اختبار ومشروع لتحديد جاهزية الطالب للانتقال."], ["شروط الانتقال", "اجتياز تقييم نهاية المستوى والالتزام بالحضور."]]
    : [["Admission assessment", "An initial assessment to determine the appropriate level."], ["In-level assessment", "Continuous follow-up through activities and projects."], ["End-of-level assessment", "A test and a project to confirm readiness to progress."], ["Progression conditions", "Passing the end-of-level assessment and attendance commitment."]]
  ).map((item) => `<article><h3>${item[0]}</h3><p>${item[1]}</p></article>`).join("");
  return `${hero({
    eyebrow: "TKA LEARNING PATHWAY",
    title: isAr ? "رحلة الإنجليزية التقنية (Tech English Journey)" : program.title,
    copy: isAr ? "English for Future Technology — برنامج متكامل لبناء الإنجليزية التقنية: 12 شهرًا / 4 مستويات / 3 شهور لكل مستوى." : "English for Future Technology — an integrated program to build technical English: 12 months / 4 levels / 3 months per level.",
    image: "/web/assets/hero-tka.png",
    action: { href: "admissions.html?program=tech-english", label: isAr ? "ابدأ التسجيل" : "Start registration" },
    className: "hero-program",
  })}
  <section class="section wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "عن البرنامج" : "ABOUT THE PROGRAM"}</p><h2>${isAr ? "برنامج لغوي متخصص<br>يجسر بين الإنجليزية والتكنولوجيا." : "A specialized language program<br>bridging English and technology."}</h2><p class="intro-copy">${isAr ? "Tech English Journey هو برنامج لغوي متخصص يجمع بين تعلم اللغة الإنجليزية والتأهيل التقني، ويصمم ليمنح الطالب أساسًا لغويًا قويًا موظفًا في مجال التكنولوجيا والبرمجة والذكاء الاصطناعي. ينتقل الطالب خلال البرنامج من مستوى A1 إلى B2 وفق الإطار الأوروبي المرجعي للغات (CEFR)." : "Tech English Journey is a specialized language program combining English learning with technical qualification, designed to give the student a strong linguistic foundation applied in technology, programming, and artificial intelligence. The student progresses from A1 to B2 per the CEFR framework."}</p><p class="intro-copy">${isAr ? "الفئة المستهدفة: الطلاب والشباب المهتمون بالتكنولوجيا والراغبون في تطوير إنجليزية تقنية تؤهلهم للدراسة والمشروعات وسوق العمل المستقبلي. المتطلب المسبق: يخضع المتقدم لتقييم مبدئي لتحديد مستواه اللغوي، ويُحدد المستوى المناسب للالتحاق بناءً على نتيجة التقييم." : "Target audience: students and youth interested in technology who wish to develop technical English qualifying them for study, projects, and the future job market. Prerequisite: the applicant undergoes an initial assessment to determine their linguistic level, and the appropriate level is set based on the result."}</p><div class="te-facts">${facts}</div><a class="inline-link" href="programs.html">${isAr ? "العودة إلى كل البرامج" : "Back to all programs"} <span aria-hidden="true">→</span></a></section>
  <section class="section wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "هيكل البرنامج" : "PROGRAM STRUCTURE"}</p><h2>${isAr ? "رحلة متدرجة من A1 إلى B2.<br>أربعة مستويات · ثلاثة أشهر لكل مستوى." : "A stepped journey from A1 to B2.<br>Four levels · three months each."}</h2></section>
  ${journey}
  <section class="section wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "المخرجات النهائية" : "FINAL OUTCOMES"}</p><h2 class="te-list-heading">${isAr ? "بنهاية الرحلة يكون الطالب قادرًا على…" : "By the end of the journey the student can…"}</h2>${outcomeList(isAr
    ? ["التحدث بثقة في المواقف اليومية والتقنية", "التعلم من مصادر تقنية أجنبية", "فهم مصطلحات البرمجة والذكاء الاصطناعي", "تقديم أفكاره ومشاريعه بالإنجليزية", "امتلاك أساس لغوي وتقني قوي للمستقبل"]
    : ["Speak with confidence in daily and technical situations", "Learn from foreign technical sources", "Understand programming and AI terminology", "Present ideas and projects in English", "Hold a strong linguistic and technical foundation for the future"])}</section>
  <section class="section te-alt"><div class="wrap"><p class="eyebrow eyebrow-blue"><span></span> ${isAr ? "آلية التقييم والانتقال" : "ASSESSMENT AND PROGRESSION"}</p><h2>${isAr ? "تقييم واضح<br>وانتقال مدروس." : "Clear assessment<br>and considered progression."}</h2><div class="te-grid">${assessment}</div></div></section>
  <section class="section callout"><div class="wrap callout-inner"><p class="eyebrow"><span></span> ${isAr ? "الخطوة التالية" : "NEXT STEP"}</p><h2>${isAr ? "جاهز لتبدأ رحلة Tech English Journey؟" : "Ready to start the Tech English Journey?"}</h2><p>${isAr ? "ابدأ بتسجيلك وسنحدد مستواك اللغوي من خلال تقييم مبدئي." : "Start your registration and we will determine your language level through an initial assessment."}</p><a class="button button-light" href="admissions.html?program=tech-english">${isAr ? "ابدأ التسجيل" : "Start registration"} <span aria-hidden="true">→</span></a></div></section>`;
}

function renderProgram(program) {
  if (program.id === "tech-makers") return renderTechMakers(program);
  if (program.id === "tech-english") return renderTechEnglish(program);
  return `${hero({ eyebrow: "TKA LEARNING PATHWAY", title: program.title, copy: program.summary, image: "/web/assets/hero-tka.png", action: { href: "admissions.html?program=" + program.id, label: "Start registration" }, className: "hero-program" })}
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
  footerRoot.innerHTML = `<div class="home-footer-frame"><footer class="site-footer"><div class="wrap footer-main"><div class="footer-brand"><a href="/" aria-label="TKA Egypt home"><img src="${assetBase}assets/logo-white-header.png" alt="TKA Egypt"></a><p>Learn, make, grow.</p></div><div class="footer-links"><div><p class="footer-label">EXPLORE</p><a href="/">Home</a><a href="/about">About us</a><a href="/web/programs.html">Programs</a></div><div><p class="footer-label">QUICK LINKS</p><a href="/web/admissions.html">Admissions</a><a href="/web/certificate.html">Certificate</a><a href="/web/login.html">Login</a></div></div></div><div class="wrap footer-bottom"><span>© ${new Date().getFullYear()} TKA Egypt</span><span>Learning with purpose. Building what’s next.</span><a href="/web/privacy.html">Privacy</a><a class="lang-switch" href="${switcherHref}" hreflang="${isArabicPage ? 'en' : 'ar'}">${switcherLabel}</a></div></footer></div>`;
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
