const $ = (id) => document.getElementById(id);
const tabKey = "orgado.ai.session";

export function connectionSettings(archive) {
  const desktop = window.orgadoDesktop;
  const remember = $("agent-remember");
  const model = $("agent-model");
  const prefs = archive.preferences();
  const route = $("agent-route"),
    address = $("agent-proxy"),
    result = $("agent-network-result");
  $("agent-network").hidden = !desktop?.testNetwork;
  const proxy = () => (route.value === "manual" ? address.value.trim() : null);
  function refreshRoute() {
    const manual = route.value === "manual";
    $("agent-proxy-field").hidden = !manual;
    $("agent-route-hint").textContent = manual
      ? "Nur einen von der IT freigegebenen Proxy ohne Anmeldedaten eintragen. Die Einstellung gilt nach erfolgreicher Verbindung für die KI."
      : "OrgadO nutzt die Proxy-Einstellungen von Windows. Der Test sendet weder den API-Schlüssel noch Projektdaten.";
    result.textContent = "";
    delete result.dataset.ok;
  }
  route.onchange = refreshRoute;
  address.oninput = refreshRoute;
  refreshRoute();
  async function testNetwork() {
    result.textContent = "Erreichbarkeit von api.openai.com wird geprüft …";
    delete result.dataset.ok;
    try {
      const data = await desktop.testNetwork(proxy());
      result.dataset.ok = String(data.ok);
      result.textContent = [data.message, data.route && "Netzwerkweg · " + data.route]
        .filter(Boolean)
        .join(" ");
    } catch {
      result.textContent = "Der Netzwerktest konnte nicht gestartet werden.";
      result.dataset.ok = "false";
    }
  }
  let saved = false;
  if ([...model.options].some((option) => option.value === prefs.model)) model.value = prefs.model;
  remember.checked = prefs.remember !== false;
  $("agent-save-option").hidden = !desktop;
  function hint() {
    if (!desktop) return;
    $("agent-storage").textContent = remember.checked
      ? "OrgadO speichert den geprüften Schlüssel verschlüsselt in deinem Windows-Profil. Wer dieses Konto nutzt, kann die KI verwenden."
      : saved
        ? "Beim Verbinden wird der gespeicherte Schlüssel gelöscht. Diese Sitzung endet nach zwei Stunden ohne Aktivität oder beim Schließen."
        : "Nur für diese Sitzung. Nach zwei Stunden ohne Aktivität oder beim Schließen musst du den Schlüssel erneut eingeben.";
  }
  remember.onchange = hint;
  hint();
  function warning(text = "") {
    $("agent-warning").textContent = text;
    $("agent-warning").hidden = !text;
    $("agent-feedback").textContent = text;
  }
  function tab(id) {
    try {
      if (id) sessionStorage.setItem(tabKey, id);
      else sessionStorage.removeItem(tabKey);
    } catch {}
  }
  async function vault(action, id) {
    try {
      return await desktop.connection(action, id);
    } catch {
      return { ok: false };
    }
  }
  async function restore() {
    if (!desktop) {
      try {
        const session = sessionStorage.getItem(tabKey);
        if (!session) return null;
        const response = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-OrgadO": "1" },
          body: JSON.stringify({ session }),
          cache: "no-store",
        });
        const result = await response.json();
        if (response.ok && result.session === session && result.model) return result;
        tab(null);
      } catch {}
      return null;
    }
    const result = await vault("restore");
    saved = !!result.session || !result.ok;
    if (!result.ok)
      warning(
        "Gespeicherte KI-Verbindung nicht lesbar. Bitte erneut einrichten oder in den Einstellungen löschen.",
      );
    if (result.session) {
      model.value = result.session.model;
      route.value = result.session.proxy ? "manual" : "system";
      address.value = result.session.proxy || "";
      refreshRoute();
      remember.checked = true;
    }
    hint();
    return result.session || null;
  }
  async function forget() {
    if (desktop && saved && !(await vault("forget")).ok) {
      warning("Der gespeicherte Schlüssel konnte nicht gelöscht werden. Bitte erneut versuchen.");
      return false;
    }
    if (!desktop) tab(null);
    saved = false;
    hint();
    warning();
    return true;
  }
  async function connected(session, persist) {
    archive.setPreferences({ model: session.model, remember: persist });
    warning();
    if (!desktop) tab(session.session);
    else if (!persist) return forget();
    else {
      const result = await vault("save", session.session);
      if (!result.ok) {
        warning(
          "Verbunden, aber die neue Verbindung konnte nicht verschlüsselt gespeichert werden. " +
            (saved
              ? "Die bisherige Speicherung bleibt bestehen."
              : "Der Schlüssel gilt nur für diese Sitzung."),
        );
        return false;
      }
      saved = true;
      hint();
    }
    return true;
  }
  return { restore, connected, forget, proxy, testNetwork, saved: () => saved };
}
