/**
 * Turns stitched threads into files you keep: one Markdown file per chat, a CSV of every
 * message, and a JSON archive. All times are UTC so the files read the same anywhere.
 */
import type { Message, Thread } from "./model";

export const ARCHIVE_VERSION = 1;
export const CSV_HEADER = ["thread_id", "thread", "time_utc", "timestamp_ms", "sender", "text", "attachments", "reactions", "unsent", "source"];

export function utc(ms: number): string {
  return ms > 0 ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "unknown time";
}

export function dayOf(ms: number): string {
  return ms > 0 ? new Date(ms).toISOString().slice(0, 10) : "Unknown date";
}

export function timeOf(ms: number): string {
  return ms > 0 ? utc(ms).slice(11) : "time unknown";
}

/** Stable short id for a chat, printed in the CSV so chats with the same title stay apart. */
export function threadId(key: string): string {
  return shortHash(key);
}

export function slug(title: string, key: string): string {
  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${s || "chat"}-${shortHash(key)}`;
}

export function toMarkdown(t: Thread): string {
  const lines = [`# ${t.title}`, "", `Participants: ${t.participants.join(", ")}`, `Messages: ${t.messages.length}`, ""];
  let day = "";
  for (const m of t.messages) {
    const d = dayOf(m.ts);
    if (d !== day) {
      lines.push(`## ${d}`, "");
      day = d;
    }
    lines.push(`**${m.sender || "Unknown"}** (${timeOf(m.ts)}): ${describe(m)}`, "");
  }
  return lines.join("\n");
}

/** One-line body for a message: text, then what was attached or what happened. Markdown for files, plain for the screen. */
export function describe(m: Message, markdown = true): string {
  const note = (s: string) => (markdown ? `_(${s})_` : `(${s})`);
  const bits: string[] = [];
  if (m.unsent) bits.push(note("unsent"));
  if (m.text) bits.push(m.text);
  if (m.callSeconds !== null) bits.push(note(`call, ${m.callSeconds} s`));
  for (const a of m.attachments) {
    if (a.kind === "share") {
      const uri = a.uri ?? "";
      // Only http(s) becomes a clickable Markdown link; anything else (javascript:, data:) stays plain text.
      bits.push(markdown && /^https?:\/\//i.test(uri) ? `[link](<${uri}>)` : `(link: ${uri})`);
    }
    else bits.push(note(`${a.kind}${a.uri ? `: ${a.uri.split("/").pop()}` : ""}`));
  }
  if (m.reactions.length) bits.push(`[${m.reactions.map((r) => `${r.reaction} ${r.actor}`).join(", ")}]`);
  return bits.join(" ") || note("empty");
}

export function toCsv(threads: Thread[]): string {
  const rows = [CSV_HEADER.join(",")];
  for (const t of threads) {
    for (const m of t.messages) {
      rows.push(
        [threadId(t.key), t.title, utc(m.ts), String(m.ts), m.sender, m.text,
          m.attachments.map((a) => `${a.kind}:${a.uri ?? ""}`).join(" | "),
          m.reactions.map((r) => `${r.reaction} ${r.actor}`).join(" | "),
          m.unsent ? "yes" : "", m.source].map(csvCell).join(","),
      );
    }
  }
  return rows.join("\r\n") + "\r\n";
}

/** A leading = + - @ (after any spaces, ASCII or full-width) makes spreadsheets run a formula; a quote keeps it text. */
export function formulaGuard(v: string): string {
  return /^[\s]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r]/.test(v) ? `'${v}` : v;
}

export function csvCell(v: string): string {
  const safe = formulaGuard(v);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export interface Archive {
  app: "chat-stitch";
  version: number;
  threads: Array<Pick<Thread, "key" | "title" | "participants" | "messages">>;
}

export function toJson(threads: Thread[]): string {
  const archive: Archive = {
    app: "chat-stitch",
    version: ARCHIVE_VERSION,
    threads: threads.map((t) => ({ key: t.key, title: t.title, participants: t.participants, messages: t.messages })),
  };
  return JSON.stringify(archive, null, 1);
}

/** 32-bit FNV-1a, hex. Stable across runs; used for file names and fingerprints. */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
