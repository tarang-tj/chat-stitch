/**
 * Builds the download (one zip: a Markdown file per chat, all messages as CSV, a JSON archive),
 * then reads the CSV and JSON back and shows the receipt before offering the file.
 */
import { strToU8, zipSync } from "fflate";
import type { Thread } from "../model";
import { slug, toCsv, toJson, toMarkdown } from "../exporters";
import { buildReceipt, type Receipt } from "../receipt";
import { clear, h, plural } from "./dom";

export function buildDownload(threads: Thread[], readFromFiles?: number): { zip: Uint8Array; receipt: Receipt } {
  const csv = toCsv(threads);
  const json = toJson(threads);
  const receipt = buildReceipt(threads, json, csv, readFromFiles);
  const files: Record<string, Uint8Array> = {
    "chat-stitch/all-messages.csv": strToU8("\uFEFF" + csv), // BOM so Excel opens UTF-8 correctly
    "chat-stitch/archive.json": strToU8(json),
    "chat-stitch/RECEIPT.txt": strToU8(receiptText(receipt)),
  };
  for (const t of threads) files[`chat-stitch/chats/${slug(t.title, t.key)}.md`] = strToU8(toMarkdown(t));
  return { zip: zipSync(files, { level: 6 }), receipt };
}

export function renderReceipt(root: HTMLElement, r: Receipt): void {
  clear(root);
  root.append(
    h("p", { class: r.allOk ? "ok" : "warning", role: "status" },
      r.allOk
        ? `Checked: ${plural(r.totals.readFromFiles, "message")} read from your files = ${r.totals.kept.toLocaleString("en-US")} kept + ${r.totals.duplicates.toLocaleString("en-US")} overlap removed, and all ${plural(r.rows.length, "chat")} came back from the CSV and the JSON unchanged.`
        : "Read back failed: at least one chat came back different. Do not delete your original export."),
  );
  const table = h("table", {},
    h("thead", {}, h("tr", {}, h("th", {}, "Chat"), h("th", {}, "Read"), h("th", {}, "Overlap"), h("th", {}, "Kept"), h("th", {}, "JSON"), h("th", {}, "CSV"), h("th", {}, "Same messages"))));
  const body = h("tbody");
  for (const row of r.rows) {
    body.append(h("tr", {}, h("td", {}, row.title), h("td", {}, String(row.read)), h("td", {}, String(row.overlap)), h("td", {}, String(row.expected)), h("td", {}, String(row.jsonCount)),
      h("td", {}, String(row.csvCount)), h("td", {}, row.fingerprintOk ? "yes" : "NO")));
  }
  table.append(body);
  root.append(table);
}

export function receiptText(r: Receipt): string {
  const lines = [
    "Chat Stitch receipt",
    `Messages read from your files: ${r.totals.readFromFiles}`,
    `Overlap removed (same message in both exports): ${r.totals.duplicates}`,
    `Messages kept: ${r.totals.kept}`,
    `Garbled text fields repaired: ${r.totals.repaired}`,
    `Read-back check: ${r.allOk ? "PASSED" : "FAILED"}`,
    "",
    "chat\tread\toverlap\tkept\tjson\tcsv\tsame_messages",
    ...r.rows.map((x) => `${x.title}\t${x.read}\t${x.overlap}\t${x.expected}\t${x.jsonCount}\t${x.csvCount}\t${x.fingerprintOk ? "yes" : "NO"}`),
  ];
  return lines.join("\n") + "\n";
}

export function saveBytes(bytes: Uint8Array, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
