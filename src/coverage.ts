/**
 * What each conversation's history covers, and where it might have holes.
 * The DYI export stops where a chat moved to end-to-end encryption; the newer part
 * only exists in secure storage. If you only downloaded one of them, this says so.
 */
import type { Message, Thread } from "./model";

export const GAP_DAYS = 30;
const DAY = 86_400_000;

export interface Span {
  first: number;
  last: number;
  count: number;
}

export interface Coverage {
  dyi: Span | null;
  e2ee: Span | null;
  /** Longest silence between consecutive messages, in days, with where it starts. */
  longestGap: { days: number; from: number; to: number } | null;
  /** Media referenced by messages whose file was not in what you loaded. */
  missingMedia: number;
  mediaReferenced: number;
  warnings: string[];
}

/** Loaded paths indexed by file name, so the media check stays fast on big exports. */
export type PathIndex = Map<string, string[]>;

export function indexPaths(paths: Iterable<string>): PathIndex {
  const idx: PathIndex = new Map();
  for (const p of paths) {
    const name = p.split("/").pop() ?? p;
    idx.set(name, [...(idx.get(name) ?? []), p]);
  }
  return idx;
}

export function coverage(t: Thread, loaded: PathIndex | null = null): Coverage {
  const dyi = span(t.messages.filter((m) => m.source === "dyi"));
  const e2ee = span(t.messages.filter((m) => m.source === "e2ee"));
  const warnings: string[] = [];
  const switchedToE2ee = t.folders.includes("e2ee_cutover");
  if (dyi && !e2ee && switchedToE2ee) {
    warnings.push("This chat moved to end-to-end encryption, but no secure-storage chat was matched to it. Messages after the switch are missing, or are listed as a separate chat if the members changed.");
  }
  if (e2ee && !dyi) {
    warnings.push("Only the encrypted-storage part was loaded. Older history is in Facebook's Download Your Information export.");
  }
  if (dyi && e2ee && e2ee.first - dyi.last > GAP_DAYS * DAY) {
    warnings.push(`${days(e2ee.first - dyi.last)} days pass between the last DYI message and the first encrypted one.`);
  }
  const longestGap = gap(t.messages);
  let mediaReferenced = 0;
  let missingMedia = 0;
  for (const m of t.messages) {
    for (const a of m.attachments) {
      if (a.kind === "share" || !a.uri) continue;
      mediaReferenced++;
      if (loaded && !hasFile(loaded, a.uri)) missingMedia++;
    }
  }
  if (missingMedia > 0) warnings.push(`${missingMedia} of ${mediaReferenced} photos, videos or files are referenced but were not in what you loaded.`);
  return { dyi, e2ee, longestGap, missingMedia, mediaReferenced, warnings };
}

function span(ms: Message[]): Span | null {
  if (!ms.length) return null;
  let first = Infinity;
  let last = -Infinity;
  for (const m of ms) {
    if (m.ts < first) first = m.ts;
    if (m.ts > last) last = m.ts;
  }
  return { first, last, count: ms.length };
}

function gap(sorted: Message[]): Coverage["longestGap"] {
  let best: Coverage["longestGap"] = null;
  for (let i = 1; i < sorted.length; i++) {
    const d = sorted[i]!.ts - sorted[i - 1]!.ts;
    if (!best || d > (best.to - best.from)) best = { days: days(d), from: sorted[i - 1]!.ts, to: sorted[i]!.ts };
  }
  return best;
}

/**
 * Export URIs are relative ("./media/x.jpg", "messages/inbox/.../photos/a.jpg").
 * A loaded path matches when one ends with the other at a folder boundary, and the
 * file names must agree, so a bare "a.jpg" elsewhere does not count.
 */
export function hasFile(loaded: PathIndex, uri: string): boolean {
  const tail = uri.replace(/^\.?\//, "");
  const name = tail.split("/").pop() ?? tail;
  for (const p of loaded.get(name) ?? []) {
    if (p === tail || p.endsWith("/" + tail) || (tail.endsWith("/" + p) && p.includes("/"))) return true;
  }
  return false;
}

function days(ms: number): number {
  return Math.round(ms / DAY);
}
