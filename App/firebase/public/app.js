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
