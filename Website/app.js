const html = document.documentElement;
const themeToggle = document.getElementById("theme-toggle");
const menuToggle = document.getElementById("menu-toggle");
const navLinks = document.getElementById("nav-links");
const yearEl = document.getElementById("year");
const faviconEl = document.getElementById("favicon");
const STORAGE_KEY = "connectio-site-theme";

function getSavedTheme() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

function syncThemeAssets(mode, overrideMedia) {
  const isLight = mode === "light";
  document.querySelectorAll("[data-theme-src-light]").forEach((img) => {
    const next = isLight
      ? img.getAttribute("data-theme-src-light")
      : img.getAttribute("data-theme-src-dark");
    if (next && img.getAttribute("src") !== next) {
      img.setAttribute("src", next);
    }
  });
  if (overrideMedia) {
    document.querySelectorAll('link[rel="icon"][media]').forEach((el) => el.remove());
  }
  if (faviconEl) {
    faviconEl.setAttribute(
      "href",
      isLight
        ? "brand/connectio-icon-light-circle.png"
        : "brand/connectio-icon-circle.png",
    );
  }
}

const initialMode = html.getAttribute("data-theme") || getSavedTheme() || "dark";
syncThemeAssets(initialMode, Boolean(getSavedTheme()));

if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    html.setAttribute("data-theme", next);
    syncThemeAssets(next, true);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  });
}

if (menuToggle && navLinks) {
  menuToggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(open));
  });
  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });
}

if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const targets = document.querySelectorAll(".card, .step, .stat, .faq-item, .cta-box");
  targets.forEach((el) => el.classList.add("reveal"));
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 },
  );
  targets.forEach((el) => observer.observe(el));
}
