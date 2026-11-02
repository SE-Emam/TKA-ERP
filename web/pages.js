const programs = [
  { id: "tech-makers", title: "Tech Makers", summary: "Explore technology through guided practice, creative problem-solving, and projects.", mark: "TM" },
  { id: "techno-math", title: "Techno Math", summary: "Discover mathematical ideas through a practical, technology-connected learning path.", mark: "TM" },
  { id: "tech-english", title: "Tech English", summary: "Build English communication skills through a learning path connected to technology.", mark: "TE" },
  { id: "digitalization", title: "Digitalization", summary: "Explore digital tools and practical skills for a changing world.", mark: "DX" },
  { id: "free-courses", title: "Free Courses", summary: "Explore free learning opportunities and access course content after registration activation.", mark: "FC" },
];

const pageId = document.body.dataset.page || "home";
const headerRoot = document.querySelector("#site-header");
const pageRoot = document.querySelector("#page-content");
const footerRoot = document.querySelector("#site-footer");

function programLinks() {
  return programs.map((program) => `<a href="${program.id}.html">${program.title}</a>`).join("");
}

function renderHeader() {
  const logo = "assets/logo-blue-header.png";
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
    image: "assets/hero-tka.png",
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
    image: "assets/about-hero.png",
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

function renderProgram(program) {
  return `${hero({ eyebrow: "TKA LEARNING PATHWAY", title: program.title, copy: program.summary, image: "assets/hero-tka.png", action: { href: "admissions.html?program=" + program.id, label: "Start registration" }, className: "hero-program" })}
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
  footerRoot.innerHTML = `<div class="home-footer-frame"><footer class="site-footer"><div class="wrap footer-main"><div class="footer-brand"><a href="/" aria-label="TKA Egypt home"><img src="assets/logo-white-header.png" alt="TKA Egypt"></a><p>Learn, make, grow.</p></div><div class="footer-links"><div><p class="footer-label">EXPLORE</p><a href="/">Home</a><a href="/about">About us</a><a href="/web/programs.html">Programs</a></div><div><p class="footer-label">QUICK LINKS</p><a href="/web/admissions.html">Admissions</a><a href="/web/certificate.html">Certificate</a><a href="/web/login.html">Login</a></div></div></div><div class="wrap footer-bottom"><span>© ${new Date().getFullYear()} TKA Egypt</span><span>Learning with purpose. Building what’s next.</span><a href="/web/privacy.html">Privacy</a><a class="lang-switch" href="${switcherHref}" hreflang="${isArabicPage ? 'en' : 'ar'}">${switcherLabel}</a></div></footer></div>`;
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
