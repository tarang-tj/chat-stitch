/** One set of load totals, shared by the status sentence and the totals strip so they cannot disagree. */
import { clear, h, plural } from "./dom";
import type { Row } from "./thread-list";

export interface Totals {
  chats: number;
  read: number;
  kept: number;
  overlap: number;
  repaired: number;
  warned: number;
}

export function summarize(rows: Row[], read: number): Totals {
  let kept = 0;
  let overlap = 0;
  let repaired = 0;
  for (const { thread: t } of rows) {
    kept += t.messages.length;
    overlap += t.duplicatesRemoved;
    repaired += t.textRepaired;
  }
  return { chats: rows.length, read, kept, overlap, repaired, warned: rows.filter((r) => r.cov.warnings.length).length };
}

export function statusLine(label: string, s: Totals, skipped: number): string {
  return `${label}: ${plural(s.chats, "chat")}, ${plural(s.kept, "message")} kept, ${plural(s.overlap, "overlapping message")} removed, ${plural(s.repaired, "garbled field")} repaired, ${plural(s.warned, "chat")} with warnings.` +
    (skipped ? ` Skipped ${plural(skipped, "unreadable file")}.` : "");
}

/** The strip under the chat view: the same totals as the status line, one figure per cell. */
export function renderTotals(root: HTMLElement, s: Totals): void {
  clear(root);
  const cells: [number, string, string][] = [
    [s.chats, "chat", "chats"],
    [s.read, "message read", "messages read"],
    [s.kept, "kept", "kept"],
    [s.overlap, "overlap removed", "overlap removed"],
    [s.repaired, "text field repaired", "text fields repaired"],
    [s.warned, "chat with warnings", "chats with warnings"],
  ];
  for (const [n, one, many] of cells) {
    root.append(h("div", {}, h("dt", {}, n.toLocaleString("en-US")), h("dd", {}, n === 1 ? one : many)));
  }
}
