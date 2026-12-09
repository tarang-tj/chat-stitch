/** Right column: the stitched transcript, with the encryption switch-over marked, missing media flagged, and search. */
import { describe, timeOf } from "../exporters";
import { hasFile } from "../coverage";
import type { Message } from "../model";
import { clear, day, h, plural } from "./dom";
import type { Row } from "./thread-list";

const MAX_RENDER = 2000;

export function renderViewer(root: HTMLElement, row: Row | null, query: string): void {
  clear(root);
  if (!row) {
    root.append(h("p", { class: "muted" }, "Pick a chat on the left."));
    return;
  }
  const { thread: t, cov } = row;
  const q = query.trim().toLowerCase();
  const shown = q ? t.messages.filter((m) => `${m.sender} ${m.text}`.toLowerCase().includes(q)) : t.messages;

  root.append(
    h("h2", {}, t.title),
    h("p", { class: "muted" }, `${t.participants.join(", ")} · ${plural(t.messages.length, "message")}`),
    coverageLine(row),
  );
  for (const w of cov.warnings) root.append(h("p", { class: "warning", role: "note" }, w));
  if (q) root.append(h("p", { class: "muted" }, `${plural(shown.length, "match", "matches")} for "${query.trim()}"`));

  const list = h("ol", { class: "messages" });
  let lastDay = "";
  let lastSource = shown[0]?.source;
  let switchShown = false;
  for (const m of shown.slice(0, MAX_RENDER)) {
    const d = day(m.ts);
    if (!q && !switchShown && lastSource === "dyi" && m.source === "e2ee") {
      switchShown = true;
      list.append(h("li", { class: "divider switch" },
        "Switched to end-to-end encryption here. Messages below come from encrypted storage; the overlap with the Facebook export was removed."));
    }
    lastSource = m.source;
    if (d !== lastDay) {
      list.append(h("li", { class: "divider" }, d));
      lastDay = d;
    }
    list.append(
      h("li", { class: `msg ${m.source}` },
        h("span", { class: "who" }, m.sender || "Unknown",
          m.source === "e2ee" ? h("span", { class: "lock", role: "img", "aria-label": "from encrypted storage", title: "From encrypted storage" }, " 🔒") : null),
        h("time", { datetime: m.ts > 0 ? new Date(m.ts).toISOString() : "" }, timeOf(m.ts)),
        h("span", { class: "body" }, describe(m, false), ...missingNotes(m, row))),
    );
  }
  root.append(list);
  if (shown.length > MAX_RENDER) {
    root.append(h("p", { class: "muted" }, `Showing the first ${MAX_RENDER.toLocaleString("en-US")}. The downloads hold all ${shown.length.toLocaleString("en-US")}.`));
  }
}

/** One note per attachment whose file was not in what was loaded. Links (shares) are never files. */
function missingNotes(m: Message, { index }: Row): HTMLElement[] {
  if (!index) return [];
  return m.attachments
    .filter((a) => a.kind !== "share" && a.uri && !hasFile(index, a.uri))
    .map((a) => h("span", { class: "missing" }, `Media file missing: ${a.uri!.split("/").pop()}. The reference is kept in the export.`));
}

function coverageLine({ cov }: Row): HTMLElement {
  const parts: string[] = [];
  if (cov.dyi) parts.push(`Facebook export: ${day(cov.dyi.first)} to ${day(cov.dyi.last)} (${cov.dyi.count})`);
  if (cov.e2ee) parts.push(`Encrypted storage: ${day(cov.e2ee.first)} to ${day(cov.e2ee.last)} (${cov.e2ee.count})`);
  if (cov.mediaReferenced) parts.push(`Media found: ${cov.mediaReferenced - cov.missingMedia} of ${cov.mediaReferenced}`);
  parts.push("Dates in UTC");
  return h("p", { class: "coverage" }, parts.join(" · "));
}
