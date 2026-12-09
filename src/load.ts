/**
 * Turns what the user picked (folders, loose JSON files, or .zip downloads) into
 * Messenger thread parts. Only JSON is decompressed; media files are only listed,
 * so a photo-heavy export does not have to fit in memory as images.
 */
import { unzipSync } from "fflate";
import type { InputFile, ThreadPart } from "./model";
import { parseFile } from "./parse";

export interface Loaded {
  parts: ThreadPart[];
  repairsByFile: Map<string, number>;
  /** Every path seen, media included, for the missing-media check. */
  paths: Set<string>;
  skipped: string[];
  /** Messages in every chat file read, before stitching; the receipt reconciles against it. */
  messagesRead: number;
}

export interface PickedFile {
  path: string;
  name: string;
  bytes: () => Promise<Uint8Array>;
}

const decoder = new TextDecoder("utf-8");

export async function expand(picked: PickedFile[]): Promise<{ files: InputFile[]; paths: Set<string> }> {
  const files: InputFile[] = [];
  const paths = new Set<string>();
  for (const p of picked) {
    if (p.name.toLowerCase().endsWith(".zip")) {
      const data = await p.bytes();
      const entries = unzipSync(data, {
        filter: (f) => {
          paths.add(`${p.name}/${f.name}`);
          return f.name.toLowerCase().endsWith(".json");
        },
      });
      // Prefix with the zip's name so two downloads with the same inner paths stay distinct.
      for (const [name, body] of Object.entries(entries)) files.push({ path: `${p.name}/${name}`, text: decoder.decode(body) });
    } else {
      paths.add(p.path);
      if (p.name.toLowerCase().endsWith(".json")) files.push({ path: p.path, text: decoder.decode(await p.bytes()) });
    }
  }
  return { files, paths };
}

export function parseAll(files: InputFile[], paths: Set<string> = new Set()): Loaded {
  const parts: ThreadPart[] = [];
  const repairsByFile = new Map<string, number>();
  const skipped: string[] = [];
  for (const f of files) {
    let data: unknown;
    try {
      data = JSON.parse(f.text);
    } catch {
      skipped.push(f.path);
      continue;
    }
    const repairs = { n: 0 };
    const part = parseFile(f.path, data, repairs);
    if (!part) continue; // profile, settings and other non-chat JSON
    parts.push(part);
    repairsByFile.set(f.path, repairs.n);
  }
  const messagesRead = parts.reduce((n, p) => n + p.messages.length, 0);
  return { parts, repairsByFile, paths, skipped, messagesRead };
}
