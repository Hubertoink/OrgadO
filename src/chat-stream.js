import { renderBody } from "./report.js";

export async function receive(response, onDelta) {
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) return response.json();
  let buffer = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line);
      if (event.result) return event.result;
      if (event.delta) onDelta(event.delta);
    }
  }
  throw Error("Antwort abgebrochen");
}

// Coalesce small token fragments to avoid constant layout while the user is reading.
export function liveAnswer(log, signal) {
  const area = document.getElementById("agent-scroll");
  const waiting = document.getElementById("agent-wait");
  const entry = document.createElement("article");
  entry.className = "live-answer";
  entry.setAttribute("aria-hidden", "true");
  let text = "",
    timer,
    follow = true;
  function paint() {
    timer = null;
    if (signal.aborted) return;
    if (!entry.isConnected) {
      waiting.hidden = true;
      log.append(entry);
    }
    entry.replaceChildren(renderBody(text, []));
    if (follow) area.scrollTop = area.scrollHeight;
  }
  function track() {
    if (entry.isConnected && area.clientHeight)
      follow = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
  }
  area.addEventListener("scroll", track);
  function close() {
    clearTimeout(timer);
    area.removeEventListener("scroll", track);
    entry.remove();
  }
  signal.addEventListener("abort", close, { once: true });
  return {
    append(delta) {
      if (signal.aborted) return;
      text += delta;
      if (!entry.isConnected) paint();
      else if (!timer) timer = setTimeout(paint, 75);
    },
    finish() {
      const status = { streamed: entry.isConnected, follow, scroll: area.scrollTop };
      close();
      return status;
    },
  };
}
