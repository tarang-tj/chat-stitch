/**
 * Merges thread parts from both exports into whole conversations.
 *
 * 1. Parts are grouped by each export's own thread identity: the DYI thread folder name
 *    (the same in every download of that chat), or the secure-storage threadName without its
 *    "_N" part suffix. Loose DYI files with no folder are grouped by title and members.
 * 2. A DYI thread and a secure-storage thread are linked only when the match is unique:
 *    first by participant set, then by title (in case storage leaves the owner out).
 *    Ambiguous matches, and chats with deleted accounts ("Facebook user"), stay separate.
 * 3. A message is overlap when the same (sender, time, text, attachment count) is in BOTH
 *    formats (the cutover window), or when the same chat was loaded from two downloads of one
 *    format: each identical message (attachment file names included) is kept as many times as
 *    the single download holding the most copies of it, so real repeats survive.
 */
import type { Message, Thread, ThreadPart } from "./model";
import { copiesToKeep, fullKey, newestFirst, threadFolder } from "./downloads";

const PLACEHOLDER = /^facebook user$/i;

interface Unit {
  id: string;
  source: ThreadPart["source"];
  parts: ThreadPart[];
}

export function participantKey(participants: string[]): string {
  return participants.map((n) => n.normalize("NFC").trim().toLowerCase()).filter(Boolean).sort().join("|");
}

export function messageKey(m: Message): string {
  return `${m.sender}\u0000${m.ts}\u0000${m.text}\u0000${m.attachments.length}`;
}

export function unitId(p: ThreadPart): string {
  const norm = (s: string) => s.normalize("NFC").trim().toLowerCase();
  if (p.source === "e2ee") return `e2ee:${norm(p.title)}`;
  // ".../inbox/bobexample_123/message_1.json" -> "bobexample_123". A file not inside its own
  // thread folder (picked on its own, renamed, or at a zip's root) is identified by title and members.
  const folder = threadFolder(p);
  if (folder) return `dyi:${folder}`;
  return `dyi:loose:${norm(p.title)}\u0000${participantKey(p.participants)}`;
}

export function stitch(parts: ThreadPart[], repairsByFile: Map<string, number> = new Map()): Thread[] {
  const units = new Map<string, Unit>();
  for (const p of parts) {
    const id = unitId(p);
    const u = units.get(id) ?? { id, source: p.source, parts: [] };
    u.parts.push(p);
    units.set(id, u);
  }
  const all = joinSameChat([...units.values()]);
  const links = linkUnits(all.filter((u) => u.source === "dyi"), all.filter((u) => u.source === "e2ee"));
  const threads: Thread[] = [];
  for (const u of all) {
    if (u.source === "e2ee" && links.has(u.id)) continue; // merged into its DYI partner below
    const partner = u.source === "dyi" ? [...links].find(([, d]) => d === u.id)?.[0] : undefined;
    const group = partner ? [...u.parts, ...units.get(partner)!.parts] : u.parts;
    threads.push(merge(u.id, group, repairsByFile));
  }
  return threads.sort((a, b) => lastTs(b) - lastTs(a));
}

/**
 * Folder and thread names are not documented as stable between exports, so two groups of the
 * same format are also joined when they have the same members and share at least one identical
 * timestamped message: two different chats cannot hold the same message at the same millisecond.
 * The same-members rule guards against one message forwarded to several chats at once.
 */
function joinSameChat(units: Unit[]): Unit[] {
  const kept: Unit[] = [];
  for (const u of units) {
    const people = memberKey(u);
    const keys = new Set(u.parts.flatMap((p) => p.messages.filter((m) => m.ts > 0).map(fullKey)));
    const twin = people && keys.size
      ? kept.find((k) => k.source === u.source && memberKey(k) === people && k.parts.some((p) => p.messages.some((m) => m.ts > 0 && keys.has(fullKey(m)))))
      : undefined;
    if (twin) twin.parts.push(...u.parts);
    else kept.push(u);
  }
  return kept;
}

function memberKey(u: Unit): string {
  const names = [...new Set(u.parts.flatMap((p) => p.participants))];
  return names.some((n) => PLACEHOLDER.test(n.trim())) ? "" : participantKey(names);
}

/** Returns e2ee unit id -> DYI unit id, for unique matches only. */
function linkUnits(dyi: Unit[], e2ee: Unit[]): Map<string, string> {
  const links = new Map<string, string>();
  const taken = new Set<string>();
  const unique = (keyOf: (u: Unit) => string) => {
    const index = new Map<string, Unit[]>();
    for (const d of dyi) if (!taken.has(d.id)) index.set(keyOf(d), [...(index.get(keyOf(d)) ?? []), d]);
    const wanted = new Map<string, Unit[]>();
    for (const e of e2ee) if (!links.has(e.id)) wanted.set(keyOf(e), [...(wanted.get(keyOf(e)) ?? []), e]);
    for (const [k, es] of wanted) {
      const ds = index.get(k);
      if (!k || es.length !== 1 || ds?.length !== 1) continue;
      links.set(es[0]!.id, ds[0]!.id);
      taken.add(ds[0]!.id);
    }
  };
  unique(memberKey);
  unique((u) => (PLACEHOLDER.test(u.parts[0]?.title.trim() ?? "") ? "" : (u.parts[0]?.title ?? "").normalize("NFC").trim().toLowerCase()));
  return links;
}

function merge(key: string, group: ThreadPart[], repairsByFile: Map<string, number>): Thread {
  const dyiKeys = new Set<string>();
  const keep = copiesToKeep(group);
  const used = new Map<string, number>();
  const messages: Message[] = [];
  let parsedCount = 0;
  let duplicatesRemoved = 0;
  // DYI first, so cutover overlap keeps the DYI copy and drops the secure-storage one;
  // within a format, the newest download first, so its copies are the ones kept.
  const ordered = newestFirst(group).sort((a, b) => (a.source === b.source ? 0 : a.source === "dyi" ? -1 : 1));
  for (const part of ordered) {
    for (const m of part.messages) {
      parsedCount++;
      const k = messageKey(m);
      if (m.ts > 0) {
        const full = fullKey(m);
        const n = used.get(full) ?? 0;
        if (n >= (keep.get(full) ?? 0)) {
          duplicatesRemoved++; // a further download's copy of a message already kept
          continue;
        }
        used.set(full, n + 1);
      }
      if (part.source === "dyi") dyiKeys.add(k);
      else if (m.ts > 0 && dyiKeys.has(k)) {
        duplicatesRemoved++;
        continue;
      }
      messages.push(m);
    }
  }
  messages.sort((a, b) => a.ts - b.ts); // stable: equal times keep file order
  const dyiTitle = group.find((p) => p.source === "dyi")?.title;
  const participants = [...new Set(group.flatMap((p) => p.participants))];
  return {
    key,
    title: dyiTitle || group[0]?.title || participants.join(", ") || "Untitled chat",
    participants,
    folders: [...new Set(group.map((p) => p.folder))].sort(),
    messages,
    parsedCount,
    duplicatesRemoved,
    textRepaired: group.reduce((n, p) => n + (repairsByFile.get(p.sourceFile) ?? 0), 0),
  };
}

function lastTs(t: Thread): number {
  return t.messages.length ? t.messages[t.messages.length - 1]!.ts : 0;
}
