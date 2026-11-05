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

function renderAdmissions() {
  const selected = new URLSearchParams(location.search).get("program") || "";
  return `<section class="page-banner"><div class="wrap"><p class="eyebrow"><span></span> TAKE YOUR NEXT STEP</p><h1>Admissions</h1><p>Review the registration information and choose a course to continue.</p></div></section>
    <section class="section wrap form-layout"><div><p class="eyebrow eyebrow-blue"><span></span> COURSE REGISTRATION</p><h2>Start your registration.</h2><p class="intro-copy">Course registration requires student and guardian details. This preview does not send or store personal information; connect an approved secure registration service before collecting real data.</p><p class="notice">Do not enter real personal information in this preview.</p></div>
      <form class="panel-form" data-preview-form><label>Course<select name="program" required><option value="">Choose a course</option>${programs.map((program) => `<option value="${program.id}" ${selected === program.id ? "selected" : ""}>${program.title}</option>`).join("")}</select></label><label>Student name<input name="student-name" autocomplete="name" required></label><label>Contact email<input type="email" name="email" autocomplete="email" required></label><button class="button button-blue" type="submit">Continue <span aria-hidden="true">→</span></button><p class="form-message" role="status" aria-live="polite"></p></form>
    </section>`;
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
  return `<article class="program-card"><div class="program-mark" aria-hidden="true">${mark}</div><p class="eyebrow eyebrow-blue"> ${isAr ? "المسار" : "TRACK"} · ${ages}</p><h2>${title}</h2><p>${focus}</p><a class="inline-link" href="admissions.html?program=tech-makers&track=${track}">${isAr ? "اكتشف المسار" : "Discover this track"} <span aria-hidden="true">→</span></a></article>`;
}

function techMakersSections(isAr) {
  const problemItems = isAr
    ? [
        ["01", "التعقيد وعدم المناسبة للفئة العمرية", "مناهج صعبة على الطفل، فلا يستوعبها ولا يستمتع بها."],
        ["02", "الاعتماد على الحفظ بدلًا من الفهم", "تكويد المعلومات دون فهم كيف تعمل أو لماذا."],
        ["03", "التركيز على الأكواد فقط", "أكواد بلا بناء شخصية أو مهارات حقيقية للطالب."],
        ["04", "غياب المشاريع والتجربة الحقيقية", "تعليم نظري لا يصل إلى تطبيق يلمسه الطالب."],
      ]
    : [
        ["01", "Complex and not age-appropriate", "Material that is hard for the child to absorb or enjoy."],
        ["02", "Memorization instead of understanding", "Storing syntax without understanding how or why it works."],
        ["03", "Code-only focus", "Code without building character or real student skills."],
        ["04", "No real projects or practice", "Theory that never reaches something the student can touch."],
      ];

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
  <section class="section wrap program-detail"><p class="eyebrow eyebrow-blue"> ${isAr ? "عن هذا المسار" : "ABOUT THIS PATHWAY"}</p><div><h2>${isAr ? "مسار تعليمي متدرّج<br>يرافق الطالب خطوة بخطوة." : "A stepped pathway<br>that walks with the student."}</h2><p class="intro-copy">${isAr ? "برنامج Tech Makers هو المسار التعليمي المتدرّج في TKA-Egypt للأطفال والناشئين من سن 8 إلى 16 سنة، صُمم ليرافق الطالب خطوة بخطوة من الأساسيات إلى بناء المشاريع والتخصصات المتقدمة مستقبلًا. ويقوم البرنامج على التعلم التفاعلي، والمشاريع العملية، وتنمية التفكير الإبداعي، وبناء الثقة والمهارات المستقبلية." : "Tech Makers is the stepped learning pathway at TKA-Egypt for children and teens aged 8 to 16. It is designed to walk with the student step by step, from the fundamentals to building projects and advanced specializations later on. The program rests on interactive learning, hands-on projects, creative thinking, and building confidence and future skills."}</p><p class="intro-copy">${isAr ? "لأننا لا نعلّم الطفل لغة برمجة فقط، بل نبني لديه عقلية تقنية متكاملة: التفكير المنطقي، وحل المشكلات، والإبداع، والثقة بالنفس، ومهارات التواصل، والاستخدام الذكي والمسؤول للذكاء الاصطناعي." : "We do not just teach a programming language. We build a complete technical mindset: logical thinking, problem-solving, creativity, self-confidence, communication skills, and smart, responsible use of AI."}</p><a class="inline-link" href="programs.html">${isAr ? "العودة إلى كل البرامج" : "Back to all programs"} <span aria-hidden="true">→</span></a></div></section>
  <section class="section wrap program-detail"><p class="eyebrow eyebrow-blue"> ${isAr ? "المشكلة التي يعالجها البرنامج" : "THE PROBLEM IT ADDRESSES"}</p><div><h2>${isAr ? "من مستخدم للتكنولوجيا<br>إلى صانع ومبتكر لها." : "From a technology user<br>into a maker of it."}</h2><p class="intro-copy">${isAr ? "مع التطور السريع في التكنولوجيا والذكاء الاصطناعي، أصبح أغلب الأطفال يستخدمون التكنولوجيا يوميًا، لكن دون فهم حقيقي لطريقة عملها. كثير منهم يقضون ساعات طويلة في الألعاب ومشاهدة المحتوى والاستخدام العشوائي، دون تطوير مهارات حقيقية تساعدهم في المستقبل." : "As technology and AI move fast, most children now use technology daily, yet without truly understanding how it works. Many spend long hours on games, content, and random use, without building real skills for the future."}</p></div></section>
  ${valuesGrid(problemItems)}
  <section class="section program-section"><div class="wrap section-heading"><div><p class="eyebrow eyebrow-blue"> ${isAr ? "ما الذي يميز البرنامج؟" : "WHAT SETS IT APART"}</p><h2>${isAr ? "سبعة أسس نبني عليها." : "Seven foundations we build on."}</h2></div></div>${valuesGrid(featureItems)}</section>
  <section class="section wrap program-detail"><p class="eyebrow eyebrow-blue"> ${isAr ? "تأثير البرنامج على الطالب" : "IMPACT ON THE STUDENT"}</p><div><h2>${isAr ? "مهارات تظهر<br>داخل الحصة وخارجها." : "Skills that show up<br>in class and beyond."}</h2><p class="intro-copy">${isAr ? "والأهم أن الطالب يبدأ في الشعور بقدرته على الابتكار والتفكير وصناعة شيء خاص به، بدلًا من مجرد استهلاك التكنولوجيا." : "Above all, the student starts to feel able to invent, to think, and to make something of his own, instead of merely consuming technology."}</p></div></section>
  ${valuesGrid(impactItems)}
  <section class="section program-section"><div class="wrap section-heading"><div><p class="eyebrow eyebrow-blue"> ${isAr ? "المسارات العمرية" : "AGE-BASED TRACKS"}</p><h2>${isAr ? "ثلاثة مسارات تعليمية متدرجة." : "Three stepped learning tracks."}</h2></div></div><div class="program-grid wrap">${trackCards.map((card) => techMakersTrackCard(isAr, card[0], card[1], card[2], card[3], card[4])).join("")}</div><p class="wrap" style="color: var(--muted); font-size: 13px; margin-top: 20px;">${isAr ? "يُحدد قبول الطالب ومساره التعليمي بعد تقييم مبدئي لمستواه المعرفي والإدراكي." : "Admission and track placement follow an initial assessment of the student’s knowledge and cognitive level."}</p></section>
  <section class="section wrap program-detail"><p class="eyebrow eyebrow-blue"> ${isAr ? "منهجية التعلم" : "HOW WE TEACH"}</p><div><h2>${isAr ? "منهجية واضحة<br>تضع الطالب أولًا." : "A clear methodology,<br>student first."}</h2></div></section>
  ${valuesGrid(methodItems)}
  <section class="section callout"><div class="wrap callout-inner"><p class="eyebrow"> ${isAr ? "الخطوة التالية" : "NEXT STEP"}</p><h2>${isAr ? "جاهز لتبدأ رحلة Tech Makers؟" : "Ready to start the Tech Makers journey?"}</h2><a class="button button-light" href="admissions.html?program=tech-makers">${isAr ? "ابدأ التسجيل" : "Start registration"} <span aria-hidden="true">→</span></a></div></section>`;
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

function renderProgram(program) {
  if (program.id === "tech-makers") return renderTechMakers(program);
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
