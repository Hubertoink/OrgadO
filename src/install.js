export function enableInstallation() {
  const manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "./manifest.webmanifest";
  document.head.append(manifest);
  const install = document.getElementById("install");
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    install.hidden = false;
    install.onclick = async () => {
      install.hidden = true;
      await event.prompt();
    };
  });
  window.addEventListener("appinstalled", () => {
    install.hidden = true;
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((error) => console.warn("Offline-Modus nicht verfügbar", error));
  }
}
