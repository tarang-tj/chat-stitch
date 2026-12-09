/** Shared types for both Messenger export formats after normalization. */

export type Source = "dyi" | "e2ee";

export interface Attachment {
  kind: "photo" | "video" | "audio" | "gif" | "file" | "sticker" | "share" | "media";
  uri: string | null;
}

export interface Reaction {
  actor: string;
  reaction: string;
}

export interface Message {
  sender: string;
  /** Milliseconds since the Unix epoch. */
  ts: number;
  text: string;
  attachments: Attachment[];
  reactions: Reaction[];
  unsent: boolean;
  /** Call length in seconds, when the message is a call record. */
  callSeconds: number | null;
  source: Source;
  /** Path of the JSON file the message came from, for the receipt. */
  sourceFile: string;
}

/** One parsed JSON file: part of a conversation from one export. */
export interface ThreadPart {
  source: Source;
  sourceFile: string;
  title: string;
  participants: string[];
  /** DYI folder (inbox, archived_threads, e2ee_cutover, ...) or "secure_storage". */
  folder: string;
  messages: Message[];
}

/** A whole conversation after both exports are merged. */
export interface Thread {
  key: string;
  title: string;
  participants: string[];
  folders: string[];
  messages: Message[];
  /** Messages read from the files, before duplicates were removed. */
  parsedCount: number;
  duplicatesRemoved: number;
  textRepaired: number;
}

export interface InputFile {
  path: string;
  text: string;
}
