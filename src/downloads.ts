/**
 * The same chat can be loaded from more than one download of the same format (an older and a
 * newer Facebook export, or two secure-storage downloads). These helpers say which download a
 * part came from and how many copies of each message one download really holds, so repeats
 * across downloads can be removed without touching messages that were really sent twice.
 */
import type { Message, ThreadPart } from "./model";

const DYI_PART = /^message_\d+\.json$/i;

/** The thread folder of a DYI part ("bobexample_123"), or "" when the file is not inside one. */
export function threadFolder(p: ThreadPart): string {
  const segs = p.sourceFile.split("/");
  const file = segs.at(-1) ?? "";
  const folder = segs.at(-2) ?? "";
  // A renamed copy ("message_1 (1).json") or a file at a zip's root is not in its own thread folder.
  return p.source === "dyi" && DYI_PART.test(file) && folder && !folder.toLowerCase().endsWith(".zip") ? folder : "";
}

/** Which download a part came from: the path above its thread folder, or the folder that holds the file. */
export function downloadOf(p: ThreadPart): string {
  const segs = p.sourceFile.split("/");
  return `${p.source}:${segs.slice(0, threadFolder(p) ? -2 : -1).join("/")}`;
}

/** Everything a downloaded copy of a message keeps. Attachment paths differ between downloads, so only file names count. */
export function fullKey(m: Message): string {
  const files = m.attachments.map((a) => `${a.kind}:${(a.uri ?? "").split("/").pop()}`).join("|");
  return [m.source, m.sender, m.ts, m.text, files, m.unsent, m.callSeconds].join("\u0000");
}

/**
 * For each message, the most copies any single download holds. Parts of one download never
 * overlap, so copies inside one download are real repeats; a second download adds none.
 * Messages with an unknown time are left out and always kept.
 */
export function copiesToKeep(parts: ThreadPart[]): Map<string, number> {
  const perDownload = new Map<string, Map<string, number>>();
  for (const p of parts) {
    const counts = perDownload.get(downloadOf(p)) ?? new Map<string, number>();
    for (const m of p.messages) if (m.ts > 0) counts.set(fullKey(m), (counts.get(fullKey(m)) ?? 0) + 1);
    perDownload.set(downloadOf(p), counts);
  }
  const keep = new Map<string, number>();
  for (const counts of perDownload.values()) {
    for (const [k, n] of counts) keep.set(k, Math.max(keep.get(k) ?? 0, n));
  }
  return keep;
}

/** Newest download first (by its latest message), so its copies, with any newer reactions, are the ones kept. */
export function newestFirst(parts: ThreadPart[]): ThreadPart[] {
  const latest = new Map<string, number>();
  for (const p of parts) {
    const last = p.messages.reduce((t, m) => Math.max(t, m.ts), 0);
    latest.set(downloadOf(p), Math.max(latest.get(downloadOf(p)) ?? 0, last));
  }
  return [...parts].sort((a, b) =>
    (latest.get(downloadOf(b)) ?? 0) - (latest.get(downloadOf(a)) ?? 0) || a.sourceFile.localeCompare(b.sourceFile));
}
