/** Left column: every stitched chat with where its history came from and what may be missing. */
import type { Thread } from "../model";
import type { Coverage, PathIndex } from "../coverage";
import { clear, day, h, plural } from "./dom";

export interface Row {
  thread: Thread;
  cov: Coverage;
  /** Every loaded path, for marking missing media inside the transcript; null when nothing was listed. */
  index: PathIndex | null;
}

export function renderList(root: HTMLElement, rows: Row[], selected: string | null, onPick: (key: string) => void): void {
  clear(root);
  for (const { thread: t, cov } of rows) {
    const last = t.messages.at(-1);
    // The missing-media warning gets its own line below, so count only the others here.
    const otherWarnings = cov.warnings.length - (cov.missingMedia ? 1 : 0);
    const btn = h(
      "button",
      { class: `thread${t.key === selected ? " selected" : ""}`, type: "button", "aria-pressed": String(t.key === selected) },
      h("span", { class: "thread-title" }, t.title),
      h("span", { class: "thread-meta" }, `${plural(t.messages.length, "message")}${last ? ` · last ${day(last.ts)}` : ""}`),
      h("span", { class: "tags" },
        cov.dyi ? h("span", { class: "tag dyi" }, "Facebook export") : null,
        cov.e2ee ? h("span", { class: "tag e2ee" }, h("span", { "aria-hidden": "true" }, "🔒 "), "encrypted storage") : null),
      t.duplicatesRemoved ? h("span", { class: "thread-note" }, `${t.duplicatesRemoved} overlap removed`) : null,
      cov.missingMedia ? h("span", { class: "thread-note warn" }, `⚠ ${plural(cov.missingMedia, "missing photo or file", "missing photos or files")}`) : null,
      otherWarnings > 0 ? h("span", { class: "thread-note warn" }, `⚠ ${plural(otherWarnings, "coverage warning")}`) : null,
    );
    btn.addEventListener("click", () => onPick(t.key));
    root.append(btn);
  }
}
