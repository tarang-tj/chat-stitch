/** Left column: every stitched chat with where its history came from and any warning. */
import type { Thread } from "../model";
import type { Coverage } from "../coverage";
import { clear, day, h, plural } from "./dom";

export interface Row {
  thread: Thread;
  cov: Coverage;
}

export function renderList(root: HTMLElement, rows: Row[], selected: string | null, onPick: (key: string) => void): void {
  clear(root);
  for (const { thread: t, cov } of rows) {
    const sources = [cov.dyi && "Facebook export", cov.e2ee && "encrypted storage"].filter(Boolean).join(" + ");
    const last = t.messages.at(-1);
    const btn = h(
      "button",
      { class: `thread${t.key === selected ? " selected" : ""}`, type: "button", "aria-pressed": String(t.key === selected) },
      h("span", { class: "thread-title" }, t.title),
      h("span", { class: "thread-meta" }, `${plural(t.messages.length, "message")}${last ? ` · last ${day(last.ts)}` : ""}`),
      h("span", { class: "thread-meta" }, sources),
      cov.warnings.length ? h("span", { class: "badge warn" }, plural(cov.warnings.length, "warning")) : null,
      t.duplicatesRemoved ? h("span", { class: "badge" }, `${t.duplicatesRemoved} overlap removed`) : null,
    );
    btn.addEventListener("click", () => onPick(t.key));
    root.append(btn);
  }
}
