const models = "https://api.openai.com/v1/models";
const proxyAuth =
  "Der Proxy verlangt eine Anmeldung (HTTP 407). Bitte die Windows-Firmenanmeldung oder die Proxyfreigabe prüfen.";
const unexpected =
  "Unerwartete Antwort statt der OpenAI-API. Bitte prüfen, ob eine Anmeldeseite oder ein Netzfilter den Zugriff auf api.openai.com ersetzt.";
class InvalidProxy extends Error {}

// Only a single proxy server. Never store userinfo, PAC URLs, embedded lists or bypass rules.
export function proxyAddress(value) {
  if (value == null) return null;
  try {
    if (
      typeof value !== "string" ||
      value.length > 512 ||
      !/^(?:https?|socks[45]):\/\/[^\s/?#@\\,;=]+\/?$/i.test(value)
    )
      throw Error();
    const url = new URL(value);
    if (
      !url.hostname ||
      !/^[a-z0-9._:[\]-]+$/i.test(url.hostname) ||
      url.username ||
      url.password ||
      url.port === "0"
    )
      throw Error();
    return url.protocol + "//" + url.host;
  } catch {
    throw new InvalidProxy(
      "Bitte eine gültige Proxy-Adresse der IT ohne Anmeldedaten oder Pfad eintragen, z. B. http://proxy.example.org:8080.",
    );
  }
}

export function networkMessage(error) {
  if (error instanceof InvalidProxy) return error.message;
  const reason = [error?.name, error?.message, error?.code, error?.cause?.code, error?.cause?.message]
    .join(" ")
    .toUpperCase();
  if (/PROXY_AUTH|407\b/.test(reason)) return proxyAuth;
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_SSL|ERR_TLS/.test(reason))
    return "Die TLS-Zertifikatsprüfung ist fehlgeschlagen. Bitte die IT um Prüfung der Zertifikatskette für api.openai.com bitten.";
  if (/TIMEOUT|TIMED_?OUT|ABORT/.test(reason))
    return "Zeitüberschreitung bei der Verbindung zu OpenAI. Bitte Netzwerk und Proxy prüfen.";
  if (/NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|ERR_DNS/.test(reason))
    return "Der Servername konnte nicht aufgelöst werden. Bitte DNS und Proxy prüfen.";
  if (/PROXY|TUNNEL|SOCKS/.test(reason))
    return "Der Proxy konnte keine Verbindung zu api.openai.com aufbauen. Bitte Proxy-Adresse und Freigabe durch die IT prüfen.";
  if (/REDIRECT|SYNTAXERROR/.test(reason)) return unexpected;
  return "Keine Verbindung zu api.openai.com. Bitte Internetzugang und Netzwerkfreigabe prüfen.";
}

export function responseProblem(response) {
  if (response.status === 407) return proxyAuth;
  if (response.status === 403)
    return "Zugriff verweigert (HTTP 403). Bitte Modellberechtigung und Netzwerkfreigabe für api.openai.com prüfen.";
  const contentType = response.headers.get("content-type")?.toLowerCase() || "";
  if (contentType.includes("text/html") || (response.status === 401 && !contentType.includes("json")))
    return unexpected;
}

// A PAC lookup can stall before fetch starts. Include this time in the request deadline.
async function withDeadline(operation, signal) {
  signal.throwIfAborted();
  let abort;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
      }),
    ]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

// Use Electron's network stack for AI only. Leave the local app, updater and browser session alone.
export function aiNetwork(session) {
  const net = session.fromPartition("orgado-ai-network", { cache: false });
  let active;
  let queue = Promise.resolve();
  function configure(proxy) {
    const next = queue.then(async () => {
      if (active === proxy) return;
      active = undefined;
      await net.setProxy(proxy === null ? { mode: "system" } : { mode: "fixed_servers", proxyRules: proxy });
      await net.closeAllConnections();
      active = proxy;
    });
    queue = next.catch(() => {});
    return next;
  }
  async function request(url, options, proxy) {
    options.signal.throwIfAborted();
    await withDeadline(configure(proxyAddress(proxy)), options.signal);
    return net.fetch(url, { ...options, redirect: "error", cache: "no-store" });
  }
  async function test(value) {
    let route = "";
    const signal = AbortSignal.timeout(20000);
    try {
      await withDeadline(configure(proxyAddress(value)), signal);
      const resolved = await withDeadline(net.resolveProxy(models), signal);
      route = resolved?.trim() || "";
      signal.throwIfAborted();
      // A keyless request normally returns a JSON authentication error. Never send project data.
      const response = await net.fetch(models, { signal, redirect: "error", cache: "no-store" });
      const problem = responseProblem(response);
      if (problem) return { ok: false, route, message: problem };
      if (response.status !== 401 && !response.ok)
        return {
          ok: false,
          route,
          message:
            "OpenAI antwortet mit HTTP " +
            response.status +
            ". Bitte Netzwerkfreigabe und Dienststatus prüfen.",
        };
      const data = await response.json();
      if (response.status === 401 ? !data?.error?.message : !Array.isArray(data?.data))
        return { ok: false, route, message: unexpected };
      return {
        ok: true,
        route,
        message: "OpenAI ist erreichbar. API-Schlüssel und Modell wurden nicht geprüft.",
      };
    } catch (error) {
      return { ok: false, route, message: networkMessage(error) };
    }
  }
  return { request, test };
}
