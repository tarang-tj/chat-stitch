/**
 * The read-back check, in two halves.
 * Accounting: every message read from your files is either kept or listed as overlap
 *   removed, chat by chat and in total, so nothing disappears in the merge without a count.
 * Read-back: the CSV and JSON are parsed again and each chat must come back with the same
 *   number of messages and the same fingerprint over (sender, time, text, attachments).
 */
import type { Thread } from "./model";
import { CSV_HEADER, shortHash, threadId, type Archive } from "./exporters";
import { messageKey } from "./stitch";

export interface ReceiptRow {
  title: string;
  read: number;
  overlap: number;
  expected: number;
  jsonCount: number;
  csvCount: number;
  fingerprintOk: boolean;
  accountingOk: boolean;
}

export interface Receipt {
  rows: ReceiptRow[];
  allOk: boolean;
  totals: { parsed: number; duplicates: number; kept: number; repaired: number; readFromFiles: number };
}

export function fingerprint(keys: string[]): string {
  return shortHash([...keys].sort().join("\u0001"));
}

/** `readFromFiles` is the number of messages in every parsed file, counted before stitching. */
export function buildReceipt(threads: Thread[], json: string, csv: string, readFromFiles?: number): Receipt {
  const archive = JSON.parse(json) as Archive;
  const byKey = new Map(archive.threads.map((t) => [t.key, t]));
  const csvCounts = countCsvByThread(csv);
  const rows = threads.map((t): ReceiptRow => {
    const backMsgs = byKey.get(t.key)?.messages ?? [];
    return {
      title: t.title,
      read: t.parsedCount,
      overlap: t.duplicatesRemoved,
      expected: t.messages.length,
      jsonCount: backMsgs.length,
      csvCount: csvCounts.get(threadId(t.key)) ?? 0,
      fingerprintOk: fingerprint(t.messages.map(messageKey)) === fingerprint(backMsgs.map(messageKey)),
      accountingOk: t.parsedCount === t.messages.length + t.duplicatesRemoved,
    };
  });
  const parsed = sum(threads, (t) => t.parsedCount);
  const fromFiles = readFromFiles ?? parsed;
  const csvRows = [...csvCounts.values()].reduce((a, b) => a + b, 0);
  const kept = sum(threads, (t) => t.messages.length);
  return {
    rows,
    allOk:
      fromFiles === parsed &&
      csvRows === kept &&
      rows.every((r) => r.accountingOk && r.fingerprintOk && r.jsonCount === r.expected && r.csvCount === r.expected),
    totals: { parsed, duplicates: sum(threads, (t) => t.duplicatesRemoved), kept, repaired: sum(threads, (t) => t.textRepaired), readFromFiles: fromFiles },
  };
}

/** Minimal RFC 4180 reader: enough to count our own CSV's rows per thread id. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function countCsvByThread(csv: string): Map<string, number> {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ""));
  const counts = new Map<string, number>();
  if (rows[0]?.join(",") !== CSV_HEADER.join(",")) return counts;
  for (const r of rows.slice(1)) counts.set(r[0] ?? "", (counts.get(r[0] ?? "") ?? 0) + 1);
  return counts;
}

function sum(ts: Thread[], f: (t: Thread) => number): number {
  return ts.reduce((n, t) => n + f(t), 0);
}
