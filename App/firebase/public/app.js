const html = document.documentElement;
const themeToggle = document.querySelector("#theme-toggle");
const faviconEl = document.querySelector("#favicon");
const brandLogoEl = document.querySelector("#brand-logo");
const STORAGE_KEY = "connectio-redirect-theme";

function applyTheme(mode, persist) {
  html.setAttribute("data-theme", mode);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }
  if (brandLogoEl) {
    brandLogoEl.setAttribute(
      "src",
      mode === "light"
        ? "/brand/connectio-logo-light.png"
        : "/brand/connectio-logo-dark.jpg",
    );
  }
  // Remove media-scoped icon links once an explicit theme is applied so
  // toggling overrides the OS preference cleanly.
  if (persist || savedTheme()) {
    document
      .querySelectorAll('link[rel="icon"][media]')
      .forEach((el) => el.remove());
  }
  if (faviconEl) {
    faviconEl.setAttribute(
      "href",
      mode === "light"
        ? "/brand/connectio-icon-light-circle.png"
        : "/brand/connectio-icon-circle.png",
    );
  }
}

function savedTheme() {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

const initialMode =
  savedTheme() ??
  (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
applyTheme(initialMode, false);

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next, true);
  });
}

const appLink = document.querySelector("#open-app");
const appHint = document.querySelector("#app-hint");
const appUrl = window.CONNECTIO_APP_URL;

if (appUrl && !appUrl.includes("YOUR-CLOUDFLARE-SUBDOMAIN")) {
  try {
    const url = new URL(appUrl);
    if (url.protocol === "https:") {
      appLink.href = url.href;
      appLink.removeAttribute("aria-disabled");
      appHint.hidden = true;
    } else {
      appHint.textContent = "Set a valid HTTPS app URL in site-config.js.";
    }
  } catch {
    appHint.textContent = "Set a valid HTTPS app URL in site-config.js.";
  }
}
