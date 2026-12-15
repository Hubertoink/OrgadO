import { appServer } from "./serve.mjs";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { once } from "node:events";

const address = "http://127.0.0.1:4178/";
const server = appServer();
try {
  server.listen(4178, "127.0.0.1");
  await once(server, "listening");
  console.log(
    "OrgadO läuft unter " +
      address +
      "\nDieses Fenster während der Nutzung geöffnet lassen. Zum Beenden Strg+C drücken.",
  );
} catch (error) {
  server.close();
  const sameApp =
    error.code === "EADDRINUSE" &&
    (await fetch(address, { redirect: "error", signal: AbortSignal.timeout(2500) })
      .then(
        async (response) =>
          response.ok &&
          (await response.text()) === (await readFile(new URL("../OrgadO.html", import.meta.url), "utf8")),
      )
      .catch(() => false));
  if (!sameApp) {
    console.error(
      "OrgadO konnte nicht starten. Bitte prüfe, ob eine andere Version oder Anwendung Port 4178 verwendet.",
    );
    process.exit(1);
  }
  console.log("OrgadO ist bereits gestartet.");
}
if (!process.argv.includes("--no-open")) {
  const browser = spawn("explorer.exe", [address], { stdio: "ignore", windowsHide: true });
  browser.on("error", () => console.log("Bitte im Browser öffnen: " + address));
  browser.unref();
}
