/* TKA Egypt — /web static pages header bridge (presentation only).
   Owner directive 2026-11-04: the account entry lives INSIDE the hamburger
   panel as a plain link on collapsed layouts (tablet 701-900px, phone <=700px).
   Protected files (web/pages.js, web/*.html) are untouched; this script is
   injected at transformIndexHtml time by the Vite plugin in vite.config.ts.
   It only appends the account link into the panel rendered by pages.js;
   open/close, Escape, and dropdown logic remain pages.js-owned.
   Static /web pages carry no auth session, so the link points to the
   React app login route and reads "Login" (the pages' UI language). */

(function () {
  function appendAccountLink() {
    var headerRoot = document.querySelector('#site-header');
    var nav = headerRoot ? headerRoot.querySelector('.primary-nav') : null;
    if (!nav || nav.querySelector('.nav-account-link')) return nav !== null;

    var link = document.createElement('a');
    link.className = 'nav-link nav-account-link';
    link.href = '/login';
    link.setAttribute('aria-label', 'Login');
    link.textContent = 'Login';
    link.addEventListener('click', function () {
      // Mirror pages.js close-on-navigation behavior
      var toggle = document.querySelector('#site-header .menu-toggle');
      nav.classList.remove('open');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    });
    nav.appendChild(link);
    return true;
  }

  function bridge() {
    // pages.js renders the header synchronously at module evaluation; a
    // couple of animation frames makes the dependency order fail-safe.
    var done = appendAccountLink();
    if (!done) {
      requestAnimationFrame(function () { requestAnimationFrame(appendAccountLink); });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bridge);
  } else {
    bridge();
  }
})();
