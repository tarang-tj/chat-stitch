import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseAll, expand, type PickedFile } from "../src/load";
import { stitch } from "../src/stitch";
import { csvCell, toCsv, toJson, toMarkdown, utc } from "../src/exporters";
import { buildReceipt, parseCsv } from "../src/receipt";
import { fullExport } from "./fixtures";

const threads = () => {
  const l = parseAll(fullExport());
  return stitch(l.parts, l.repairsByFile);
};

describe("exporters", () => {
  it("writes UTC times", () => {
    expect(utc(1449259924663)).toBe("2015-12-04 20:12 UTC");
  });
  it("renders a readable Markdown transcript", () => {
    const md = toMarkdown(threads().find((t) => t.title === "Bob Example")!);
    expect(md).toContain("# Bob Example");
    expect(md).toContain("## 2015-12-04");
    expect(md).toContain("**Bob Example** (20:12 UTC): Tere ära, kuidas läheb? [😆 Tee Jay]");
    expect(md).toContain("_(call, 120 s)_");
    expect(md).toContain("_(unsent)_");
  });
  it("quotes CSV cells and defuses spreadsheet formulas", () => {
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("-5")).toBe("'-5");
  });
  it("round-trips the CSV through the reader", () => {
    const rows = parseCsv(toCsv(threads()));
    expect(rows).toHaveLength(1 + 13);
    expect(rows.some((r) => r[5] === "'=SUM(A1:A9) is not a formula here")).toBe(true);
  });
});

describe("receipt", () => {
  it("confirms every chat reads back with the same messages", () => {
    const ts = threads();
    const r = buildReceipt(ts, toJson(ts), toCsv(ts));
    expect(r.allOk).toBe(true);
    expect(r.totals).toEqual({ parsed: 15, duplicates: 2, kept: 13, repaired: 4, readFromFiles: 15 });
  });
  it("fails when the JSON export lost a message", () => {
    const ts = threads();
    const json = JSON.parse(toJson(ts));
    json.threads[0].messages.pop();
    const r = buildReceipt(ts, JSON.stringify(json), toCsv(ts));
    expect(r.allOk).toBe(false);
    expect(r.rows[0]!.fingerprintOk).toBe(false);
  });
  it("fails when the CSV lost a row", () => {
    const ts = threads();
    const csv = toCsv(ts).split("\r\n");
    csv.splice(1, 1);
    expect(buildReceipt(ts, toJson(ts), csv.join("\r\n")).allOk).toBe(false);
  });
});

describe("load", () => {
  it("reads JSON out of a zip and lists media without decompressing it", async () => {
    const files = fullExport();
    const zip = zipSync({
      ...Object.fromEntries(files.map((f) => [f.path, strToU8(f.text)])),
      "secure_storage/media/a1.jpeg": new Uint8Array([1, 2, 3]),
    });
    const picked: PickedFile[] = [{ path: "export.zip", name: "export.zip", bytes: async () => zip }];
    const { files: out, paths } = await expand(picked);
    expect(out).toHaveLength(files.length);
    expect(paths.has("export.zip/secure_storage/media/a1.jpeg")).toBe(true);
  });
});

describe("download", () => {
  it("zips a transcript per chat, the CSV, the JSON and a passing receipt", async () => {
    const { buildDownload } = await import("../src/ui/export-panel");
    const { unzipSync, strFromU8 } = await import("fflate");
    const { zip, receipt } = buildDownload(threads());
    const files = unzipSync(zip);
    const names = Object.keys(files).sort();
    expect(names.filter((n) => n.startsWith("chat-stitch/chats/") && n.endsWith(".md"))).toHaveLength(3);
    expect(names).toContain("chat-stitch/all-messages.csv");
    expect(names).toContain("chat-stitch/archive.json");
    expect(strFromU8(files["chat-stitch/RECEIPT.txt"]!)).toContain("Read-back check: PASSED");
    expect([...files["chat-stitch/all-messages.csv"]!.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM for Excel
    expect(receipt.allOk).toBe(true);
  });
});
