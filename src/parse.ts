/**
 * Reads one JSON file from either Messenger export and normalizes it.
 * Formats are detected by shape, not file name, so profile and settings JSON is skipped.
 *
 * DYI ("Download Your Information"):
 *   messages/{inbox,archived_threads,e2ee_cutover,...}/<thread>/message_N.json
 *   { participants: [{name}], title, messages: [{sender_name, timestamp_ms, content, photos, share, reactions, is_unsent}] }
 * E2EE secure storage (Messenger app > End-to-end encrypted chats > Message storage > Download):
 *   <Name>_N.json + media/
 *   { participants: ["Name"], threadName, messages: [{senderName, timestamp, text, media: [{uri}], reactions, isUnsent}] }
 */
import type { Attachment, Message, Reaction, Source, ThreadPart } from "./model";
import { repair } from "./mojibake";

type Json = Record<string, unknown>;

const DYI_ATTACHMENTS: Record<string, Attachment["kind"]> = {
  photos: "photo",
  videos: "video",
  audio_files: "audio",
  gifs: "gif",
  files: "file",
};

export function detect(data: unknown): Source | null {
  if (!isObj(data) || !Array.isArray(data.messages)) return null;
  if (!Array.isArray(data.participants)) return null;
  if ("threadName" in data) return "e2ee";
  const first = data.participants[0];
  if (isObj(first) || "thread_path" in data) return "dyi";
  return null;
}

/** Latest time a JS Date can hold; anything past it (or negative) is treated as unknown (0). */
const MAX_DATE_MS = 8.64e15;

/** Normalizes Unix time to milliseconds; some exports use seconds. Unknown or impossible times become 0. */
export function toMs(t: unknown): number {
  const n = typeof t === "number" ? t : Number(t);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  return ms > MAX_DATE_MS ? 0 : ms;
}

/** Returns null for JSON that is not a Messenger thread. Counts repaired strings in `repairs`. */
export function parseFile(path: string, data: unknown, repairs: { n: number }): ThreadPart | null {
  const source = detect(data);
  if (!source || !isObj(data)) return null;
  // Only Facebook's DYI JSON is double-encoded; secure storage already holds real Unicode.
  const fx = (v: unknown): string => {
    if (typeof v !== "string") return "";
    if (source === "e2ee") return v;
    const r = repair(v);
    if (r.changed) repairs.n++;
    return r.text;
  };
  const rawParts = data.participants as unknown[];
  const participants = rawParts.map((p) => fx(isObj(p) ? p.name : p)).filter(Boolean);
  const msgs = (data.messages as unknown[]).filter(isObj);
  const messages = msgs.map((m) => (source === "dyi" ? dyiMessage(m, path, fx) : e2eeMessage(m, path, fx)));
  if (source === "dyi") messages.reverse(); // DYI lists newest first; keep same-time messages in sent order
  const title = source === "dyi" ? fx(data.title) : stripPartSuffix(fx(data.threadName));
  return {
    source,
    sourceFile: path,
    title: title || participants.join(", "),
    participants,
    folder: source === "dyi" ? dyiFolder(path) : "secure_storage",
    messages,
  };
}

function dyiMessage(m: Json, path: string, fx: (v: unknown) => string): Message {
  const attachments: Attachment[] = [];
  for (const [key, kind] of Object.entries(DYI_ATTACHMENTS)) {
    const list = m[key];
    if (Array.isArray(list)) for (const a of list) attachments.push({ kind, uri: uriOf(a) });
  }
  if (isObj(m.sticker)) attachments.push({ kind: "sticker", uri: uriOf(m.sticker) });
  if (isObj(m.share)) attachments.push({ kind: "share", uri: typeof m.share.link === "string" ? m.share.link : null });
  return {
    sender: fx(m.sender_name),
    ts: toMs(m.timestamp_ms),
    text: fx(m.content),
    attachments,
    reactions: reactions(m.reactions, fx),
    unsent: m.is_unsent === true,
    callSeconds: typeof m.call_duration === "number" ? m.call_duration : null,
    source: "dyi",
    sourceFile: path,
  };
}

function e2eeMessage(m: Json, path: string, fx: (v: unknown) => string): Message {
  const media = Array.isArray(m.media) ? m.media : [];
  return {
    sender: fx(m.senderName),
    ts: toMs(m.timestamp),
    text: fx(m.text),
    attachments: media.map((a) => ({ kind: "media" as const, uri: uriOf(a) })),
    reactions: reactions(m.reactions, fx),
    unsent: m.isUnsent === true,
    callSeconds: null,
    source: "e2ee",
    sourceFile: path,
  };
}

function reactions(v: unknown, fx: (v: unknown) => string): Reaction[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).map((r) => ({ actor: fx(r.actor), reaction: fx(r.reaction) }));
}

/** "inbox" from ".../messages/inbox/bob_123/message_1.json". */
export function dyiFolder(path: string): string {
  const parts = path.split("/");
  const i = parts.lastIndexOf("messages");
  return i >= 0 && parts[i + 1] ? parts[i + 1]! : "inbox";
}

/** Secure storage splits long chats into "Name_1.json", "Name_2.json" with threadName "Name_2". */
function stripPartSuffix(name: string): string {
  return name.replace(/_\d+$/, "");
}

function uriOf(a: unknown): string | null {
  return isObj(a) && typeof a.uri === "string" ? a.uri : null;
}

function isObj(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
