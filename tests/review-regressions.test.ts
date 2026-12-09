/** One test per confirmed code-review finding (plans/reports/code-reviewer-261208-chat-stitch.md). */
import { describe, expect, it } from "vitest";
import type { InputFile } from "../src/model";
import { parseAll } from "../src/load";
import { stitch } from "../src/stitch";
import { coverage, hasFile, indexPaths } from "../src/coverage";
import { csvCell, describe as describeMsg, toCsv, toJson, toMarkdown } from "../src/exporters";
import { buildReceipt } from "../src/receipt";

const dyi = (path: string, participants: string[], msgs: object[], title = participants[0]) =>
  ({ path, text: JSON.stringify({ participants: participants.map((name) => ({ name })), title, thread_path: path, messages: msgs }) }) as InputFile;
const e2ee = (path: string, threadName: string, participants: string[], msgs: object[]) =>
  ({ path, text: JSON.stringify({ participants, threadName, messages: msgs }) }) as InputFile;
const run = (files: InputFile[]) => {
  const l = parseAll(files);
  const threads = stitch(l.parts, l.repairsByFile);
  return { l, threads, receipt: buildReceipt(threads, toJson(threads), toCsv(threads), l.messagesRead) };
};

describe("review findings", () => {
  it("1. an empty chat does not block the download", () => {
    const { receipt, threads } = run([e2ee("s/A_1.json", "A_1", ["A", "Me"], [])]);
    expect(threads).toHaveLength(1);
    expect(receipt.allOk).toBe(true);
  });

  it("2. two photo messages at the same time from one export are both kept", () => {
    const { threads } = run([
      dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1600000000000, photos: [{ uri: "a.jpg" }] }]),
      dyi("x/messages/inbox/a_1/message_2.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1600000000000, photos: [{ uri: "b.jpg" }] }]),
    ]);
    expect(threads[0]!.messages).toHaveLength(2);
  });

  it("3. messages with unknown times are never treated as overlap", () => {
    const { threads } = run([
      dyi("x/messages/e2ee_cutover/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", content: "ok" }]),
      e2ee("s/A_1.json", "A_1", ["A", "Me"], [{ senderName: "A", text: "ok" }]),
    ]);
    expect(threads[0]!.messages).toHaveLength(2);
    expect(threads[0]!.duplicatesRemoved).toBe(0);
  });

  it("4. the receipt fails when the merge loses messages it did not account for", () => {
    const { threads, l } = run([dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1, content: "x" }, { sender_name: "A", timestamp_ms: 2, content: "y" }])]);
    threads[0]!.messages.pop(); // simulate a merge bug that drops a message silently
    expect(buildReceipt(threads, toJson(threads), toCsv(threads), l.messagesRead).allOk).toBe(false);
  });

  it("5. chats with deleted accounts stay separate", () => {
    const { threads } = run([
      dyi("x/messages/inbox/u_1/message_1.json", ["Facebook user", "Me"], [{ sender_name: "Facebook user", timestamp_ms: 1600000000000, content: "one" }]),
      dyi("x/messages/inbox/u_2/message_1.json", ["Facebook user", "Me"], [{ sender_name: "Facebook user", timestamp_ms: 1600000001000, content: "two" }]),
    ]);
    expect(threads).toHaveLength(2);
  });

  it("6. a storage file with no participants is still read", () => {
    const { threads } = run([e2ee("s/X_1.json", "X_1", [], [{ senderName: "X", timestamp: 1700000000000, text: "hi" }])]);
    expect(threads[0]!.messages).toHaveLength(1);
  });

  it("6b. storage that leaves the owner out still links to the DYI chat by title", () => {
    const { threads } = run([
      dyi("x/messages/e2ee_cutover/carol_1/message_1.json", ["Carol", "Me"], [{ sender_name: "Carol", timestamp_ms: 1700000000000, content: "a" }], "Carol"),
      e2ee("s/Carol_1.json", "Carol_1", ["Carol"], [{ senderName: "Carol", timestamp: 1700000000000, text: "a" }, { senderName: "Carol", timestamp: 1700000100000, text: "b" }]),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages.map((m) => m.text)).toEqual(["a", "b"]);
  });

  it("8. an impossible timestamp neither crashes loading nor the exports", () => {
    const { threads, receipt } = run([dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1e17, content: "far future" }])]);
    expect(threads[0]!.messages[0]!.ts).toBe(0);
    expect(toMarkdown(threads[0]!)).toContain("Unknown date");
    expect(receipt.allOk).toBe(true);
  });

  it("9. two zips with the same inner paths keep their messages apart", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const { expand } = await import("../src/load");
    const f = dyi("messages/inbox/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1600000000000, content: "x" }]);
    const zip = zipSync({ [f.path]: strToU8(f.text) });
    const { files } = await expand([
      { path: "old.zip", name: "old.zip", bytes: async () => zip },
      { path: "new.zip", name: "new.zip", bytes: async () => zip },
    ]);
    expect(new Set(files.map((x) => x.path)).size).toBe(2);
  });

  it("10. the media check matches on file name and folder, not a bare name elsewhere", () => {
    const idx = indexPaths(["x/messages/inbox/a_1/photos/a.jpg", "a.jpg"]);
    expect(hasFile(idx, "messages/inbox/a_1/photos/a.jpg")).toBe(true);
    expect(hasFile(indexPaths(["a.jpg"]), "messages/inbox/other/photos/a.jpg")).toBe(false);
  });

  it("nits: same titles count separately, formula titles pass, links and Unicode are safe", () => {
    const { receipt } = run([
      dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: 1, content: "1" }], "'=same"),
      dyi("x/messages/inbox/b_1/message_1.json", ["B", "Me"], [{ sender_name: "B", timestamp_ms: 2, content: "2" }], "'=same"),
    ]);
    expect(receipt.allOk).toBe(true);
    expect(receipt.rows.map((r) => r.csvCount)).toEqual([1, 1]);
    expect(csvCell("  =1+1")).toBe("'  =1+1");
    expect(csvCell("＝1")).toBe("'＝1");
    const msg = { sender: "A", ts: 1, text: "", attachments: [{ kind: "share" as const, uri: "javascript:alert(1)" }], reactions: [], unsent: false, callSeconds: null, source: "dyi" as const, sourceFile: "f" };
    expect(describeMsg(msg)).toBe("(link: javascript:alert(1))");
    const { threads } = run([e2ee("s/A_1.json", "A_1", ["A", "Me"], [{ senderName: "A", timestamp: 1700000000000, text: "Ã©t" }])]);
    expect(threads[0]!.messages[0]!.text).toBe("Ã©t");
  });

  it("nits: same-time DYI messages keep their sent order", () => {
    const { threads } = run([dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [
      { sender_name: "A", timestamp_ms: 5, content: "second" },
      { sender_name: "A", timestamp_ms: 5, content: "first" },
    ])]);
    expect(threads[0]!.messages.map((m) => m.text)).toEqual(["first", "second"]);
  });

  it("member change: an unmatched DYI cutover chat warns instead of silently merging", () => {
    const { threads } = run([
      dyi("x/messages/e2ee_cutover/g_1/message_1.json", ["A", "B", "Me"], [{ sender_name: "A", timestamp_ms: 1700000000000, content: "x" }], "Group"),
      e2ee("s/Group renamed_1.json", "Group renamed_1", ["A", "B", "C", "Me"], [{ senderName: "C", timestamp: 1700000100000, text: "y" }]),
    ]);
    expect(threads).toHaveLength(2);
    const old = threads.find((t) => t.title === "Group")!;
    expect(coverage(old).warnings[0]).toMatch(/separate chat if the members changed/);
  });
});
