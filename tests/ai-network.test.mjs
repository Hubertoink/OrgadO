import { test } from "node:test";
import assert from "node:assert/strict";
import { aiNetwork, proxyAddress, networkMessage, responseProblem } from "../scripts/ai-network.mjs";
import { agentHandler } from "../scripts/agent.mjs";

function setup() {
  const calls = [],
    routes = [];
  const net = {
    async setProxy(config) {
      routes.push(config);
    },
    async closeAllConnections() {},
    async resolveProxy() {
      return "PROXY firma.example:8000; DIRECT";
    },
    async fetch(url, options) {
      calls.push({ url, options });
      return Response.json({ error: { message: "Authentication required" } }, { status: 401 });
    },
  };
  const network = aiNetwork({
    fromPartition(name, options) {
      assert.equal(name, "orgado-ai-network");
      assert.equal(options.cache, false);
      return net;
    },
  });
  return { net, network, calls, routes };
}

test("Netzwerktest verwendet Windows ohne API-Schlüssel, Projektdaten oder Weiterleitungen", async () => {
  const { network, calls, routes, net } = setup();
  const result = await network.test(null);
  assert.equal(result.ok, true);
  assert.equal(result.route, "PROXY firma.example:8000; DIRECT");
  assert.deepEqual(routes, [{ mode: "system" }]);
  assert.equal(calls[0].url, "https://api.openai.com/v1/models");
  assert.equal(calls[0].options.headers, undefined);
  assert.equal(calls[0].options.body, undefined);
  assert.equal(calls[0].options.redirect, "error");
  net.fetch = async () => new Response("<html>sign in</html>", { headers: { "Content-Type": "text/html" } });
  const blocked = await network.test(null);
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /Netzfilter/);
});

test("Proxywechsel gilt für die KI, fehlerhafte Proxykonfiguration führt zu keinem direkten Wiederholungsversuch", async () => {
  const { network, calls, routes, net } = setup();
  const options = {
    method: "POST",
    body: "{}",
    signal: AbortSignal.timeout(2000),
    headers: { Authorization: "Bearer fixture" },
  };
  const url = "https://api.openai.com/v1/responses";
  await network.request(url, options, "http://proxy.example:8080");
  assert.deepEqual(routes, [{ mode: "fixed_servers", proxyRules: "http://proxy.example:8080" }]);
  assert.equal(calls[0].options.body, options.body);
  assert.equal(calls[0].options.signal, options.signal);
  assert.equal(calls[0].options.headers, options.headers);
  await network.request(url, options, null);
  assert.deepEqual(routes.at(-1), { mode: "system" });
  net.setProxy = async () => {
    throw Error("net::ERR_PROXY_CONNECTION_FAILED");
  };
  const failure = await network.test("socks5://proxy.example:1080");
  assert.equal(failure.ok, false);
  assert.match(failure.message, /Proxy/);
  assert.equal(calls.length, 2);
  await assert.rejects(network.request(url, { ...options, signal: AbortSignal.abort() }, null), {
    name: "AbortError",
  });
  assert.equal(calls.length, 2);
});

test("Manuelle Proxy-Adressen ohne Zugangsdaten, nur unterstützte Protokolle", () => {
  for (const address of [
    "",
    1,
    {},
    "http://name:secret@proxy:81",
    "http://host/pac",
    "http://server?token=test",
    "file:///test",
    "http://x;direct://",
    "https://example.org:0",
    "socks5://one,other",
  ])
    assert.throws(() => proxyAddress(address), /Proxy-Adresse/);
  for (const address of ["https://example.org", "socks4://example.org:2000", "socks5://[::1]:8080"])
    assert.equal(proxyAddress(address), address);
  assert.equal(proxyAddress(undefined), null);
});

test("Verbindungsfehler unterscheiden Proxy-Anmeldung, DNS, Zertifikate, Timeout und API-Berechtigung", () => {
  for (const [code, description] of [
    ["net::ERR_CERT_AUTHORITY_INVALID", /Zertifikat/],
    ["net::ERR_NAME_NOT_RESOLVED", /DNS/],
    ["net::ERR_PROXY_AUTH_REQUESTED", /407/],
    ["net::ERR_CONNECTION_TIMED_OUT", /Zeitüberschreitung/],
    ["net::ERR_TUNNEL_CONNECTION_FAILED", /Proxy/],
  ]) {
    const text = networkMessage(Error(code + " PRIVATE"));
    assert.match(text, description);
    assert.doesNotMatch(text, /PRIVATE/);
  }
  assert.match(responseProblem(new Response(null, { status: 407 })), /407/);
  assert.match(responseProblem(new Response(null, { status: 403 })), /403/);
  assert.match(
    responseProblem(new Response("", { status: 401, headers: { "Content-Type": "text/html" } })),
    /Anmeldeseite/,
  );
  assert.equal(responseProblem(Response.json({}, { status: 401 })), undefined);
});

test("Bestehende Verbindungen nutzen den Systemproxy, neue Sitzungen behalten ihre geprüfte Route", (t) => {
  const agent = agentHandler();
  t.after(() => agent.close());
  const settings = { model: "gpt-6.2-sol", key: "sk-test-fixture" };
  const old = agent.startSession(settings, true);
  assert.equal(agent.lookup(old.session).proxy, null);
  const next = agent.startSession({ ...settings, proxy: "http://proxy.example:8080/" }, true);
  assert.equal(agent.lookup(next.session).proxy, "http://proxy.example:8080");
  assert.equal(next.key, undefined);
});
