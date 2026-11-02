const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".primary-nav");

menuButton?.addEventListener("click", () => {
  const expanded = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!expanded));
  navigation?.classList.toggle("open", !expanded);
});

document.querySelectorAll(".dropdown-trigger").forEach((trigger) => {
  trigger.addEventListener("click", () => {
    const dropdown = trigger.closest(".nav-dropdown");
    const expanded = trigger.getAttribute("aria-expanded") === "true";
    trigger.setAttribute("aria-expanded", String(!expanded));
    dropdown?.classList.toggle("open", !expanded);
  });
});

document.addEventListener("click", (event) => {
  document.querySelectorAll(".nav-dropdown.open").forEach((dropdown) => {
    if (!dropdown.contains(event.target)) {
      dropdown.classList.remove("open");
      dropdown.querySelector(".dropdown-trigger")?.setAttribute("aria-expanded", "false");
    }
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    document.querySelectorAll(".nav-dropdown.open").forEach((dropdown) => {
      dropdown.classList.remove("open");
      dropdown.querySelector(".dropdown-trigger")?.setAttribute("aria-expanded", "false");
    });
    navigation?.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
  }
});

navigation?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    navigation.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
  });
});

document.querySelectorAll("[data-year]").forEach((node) => {
  node.textContent = new Date().getFullYear();
});

const gallery = document.querySelector(".gallery-viewport");
const galleryTrack = gallery?.querySelector(".gallery-track");
const galleryCards = gallery ? [...gallery.querySelectorAll(".gallery-card")] : [];
const galleryPrev = document.querySelector(".gallery-prev");
const galleryNext = document.querySelector(".gallery-next");

if (gallery && galleryTrack && galleryCards.length) {
  const photoGroup = document.createElement("div");
  photoGroup.className = "gallery-group";
  galleryCards.forEach((card) => photoGroup.append(card));

  const repeatedGroup = photoGroup.cloneNode(true);
  repeatedGroup.setAttribute("aria-hidden", "true");
  repeatedGroup.querySelectorAll("a,button,[tabindex]").forEach((item) => item.setAttribute("tabindex", "-1"));
  repeatedGroup.querySelectorAll("img").forEach((image) => image.alt = "");
  galleryTrack.replaceChildren(photoGroup, repeatedGroup);

  galleryPrev?.addEventListener("click", () => {
    galleryTrack.style.animationDirection = "reverse";
  });
  galleryNext?.addEventListener("click", () => {
    galleryTrack.style.animationDirection = "normal";
  });
}

// Homepage entrance and scroll-reveal effects, implemented with native browser APIs.
if (document.body.classList.contains("home-page")) {
  document.documentElement.classList.add("motion-ready");

  const revealItems = document.querySelectorAll(
    ".home-page .site-header, .home-page .home-title-reveal, .home-page .hero-actions-reveal, .home-page .reveal-on-view"
  );

  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -40px 0px" });

    revealItems.forEach((item) => revealObserver.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }

  const heroImage = document.querySelector(".hero-home .hero-image");
  if (heroImage && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.addEventListener("pointermove", (event) => {
      const bounds = heroImage.getBoundingClientRect();
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) return;
      const x = (event.clientX / window.innerWidth - 0.5) * 7;
      const y = (event.clientY / window.innerHeight - 0.5) * 5;
      heroImage.style.setProperty("--hero-shift-x", `${x}px`);
      heroImage.style.setProperty("--hero-shift-y", `${y}px`);
    }, { passive: true });
  }
}
