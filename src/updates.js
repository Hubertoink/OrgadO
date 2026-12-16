const $ = (id) => document.getElementById(id);

export async function enableUpdates(desktop, agent, notify, tasks) {
  const dialog = $("updates");
  const open = $("updates-open");
  const files = $("files");
  const automatic = $("updates-automatic");
  const action = $("updates-action");
  const progress = $("updates-progress");
  const title = files.title;
  let state;

  function restartBlocker() {
    if (!$("io-warning").hidden || !$("chat-warning").hidden)
      return "Die lokale Sicherung ist gestört. Prüfe vor dem Neustart dein Projekt und den KI-Verlauf.";
    if (tasks.pending()) return "Speichere oder verwirf zuerst deine offenen Aufgabenentwürfe.";
    if (agent.hasPendingInput())
      return "Schließe zuerst die laufende KI-Anfrage ab oder sende bzw. entferne den Entwurf und seine Anhänge.";
    return "";
  }
  function render(next) {
    const { phase, version, size, failed } = next;
    const pending = ["available", "downloading", "ready"].includes(phase);
    const blocked = phase === "ready" && restartBlocker();
    const menu = {
      available: "Update verfügbar",
      downloading: "Update wird geladen …",
      ready: "Update installieren",
    }[phase];
    if (!dialog.open && state?.phase !== phase && ["available", "ready"].includes(phase))
      notify(
        "OrgadO " + version + (phase === "ready" ? " ist bereit" : " ist verfügbar") + " · Projekt → " + menu,
      );
    state = next;
    files.classList.toggle("has-update", pending);
    files.title = pending ? title + " · " + menu : title;
    files.setAttribute("aria-label", files.title);
    open.querySelector("span").textContent = menu || "Nach Updates suchen";
    automatic.checked = next.automatic;
    $("updates-warning").hidden = !next.preferenceError;
    progress.hidden = !["checking", "downloading", "installing"].includes(phase);
    if (phase === "downloading") progress.value = next.progress;
    else progress.removeAttribute("value");
    const [status, info, label, command] = {
      idle: ["Bereit zur Suche", "", "Jetzt prüfen", "check"],
      checking: ["Suche nach Updates …", "Du kannst während der Suche weiterarbeiten."],
      current: ["OrgadO ist aktuell", "Es ist keine neuere Version verfügbar.", "Erneut prüfen", "check"],
      available: [
        "Version " + version + " ist verfügbar",
        "Der Download von GitHub umfasst " +
          Math.ceil(size / 1e6) +
          " MB. Du entscheidest, wann OrgadO neu startet.",
        "Herunterladen",
        "download",
      ],
      downloading: [
        "Version " + version + " wird geladen · " + next.progress + " %",
        "Der Download läuft weiter, wenn du dieses Fenster schließt.",
      ],
      ready: [
        "Version " + version + " ist bereit",
        blocked ||
          "OrgadO schließt sich für die Installation und startet danach neu. Dein lokal gesicherter Arbeitsstand bleibt erhalten.",
        "Installieren und neu starten",
        "install",
      ],
      installing: ["Update wird geprüft und installiert …", "OrgadO startet gleich neu."],
      error: [
        {
          check: "Update-Suche fehlgeschlagen",
          download: "Download fehlgeschlagen",
          install: "Installation konnte nicht starten",
        }[failed],
        failed === "install"
          ? "Bitte prüfe das Update erneut."
          : "Prüfe deine Internetverbindung und versuche es später erneut.",
        "Erneut prüfen",
        "check",
      ],
    }[phase];
    $("updates-status").textContent = status;
    $("updates-info").textContent = info;
    $("updates-close").textContent = pending ? "Später" : "Schließen";
    action.hidden = !command;
    action.disabled = !!blocked;
    action.textContent = label || "";
    action.onclick = () => {
      if (command === "install" && restartBlocker()) return render(state);
      desktop.update(command);
    };
  }
  desktop.onUpdate(render);
  const initial = await desktop.update("state");
  if (!initial) return;
  render(initial);
  open.hidden = false;
  automatic.onchange = () => desktop.update(automatic.checked ? "automatic" : "manual");
  open.onclick = () => {
    render(state);
    dialog.showModal();
    if (["idle", "current", "error"].includes(state.phase)) desktop.update("check");
  };
  if (initial.automatic && initial.phase === "idle") desktop.update("check");
}
