/** The same chat downloaded more than once, and loose files picked without their folders. */
import { describe, expect, it } from "vitest";
import type { InputFile } from "../src/model";
import { parseAll } from "../src/load";
import { stitch } from "../src/stitch";
import { toCsv, toJson } from "../src/exporters";
import { buildReceipt } from "../src/receipt";

const dyi = (path: string, participants: string[], msgs: object[], title = participants[0]) =>
  ({ path, text: JSON.stringify({ participants: participants.map((name) => ({ name })), title, messages: msgs }) }) as InputFile;
const e2ee = (path: string, threadName: string, participants: string[], msgs: object[]) =>
  ({ path, text: JSON.stringify({ participants, threadName, messages: msgs }) }) as InputFile;
const run = (files: InputFile[]) => {
  const l = parseAll(files);
  const threads = stitch(l.parts, l.repairsByFile);
  return { threads, receipt: buildReceipt(threads, toJson(threads), toCsv(threads), l.messagesRead) };
};

const T = 1_700_000_000_000;
const m1 = { sender_name: "A", timestamp_ms: T, content: "first" };
const m2 = { sender_name: "Me", timestamp_ms: T + 1000, content: "second", photos: [{ uri: "your_facebook_activity/messages/e2ee_cutover/a_9/photos/p.jpg" }] };
const m3 = { sender_name: "A", timestamp_ms: T + 2000, content: "only in the newer download" };

describe("repeated downloads", () => {
  it("merges an older and a newer Facebook export of one chat, keeps the extra message, and still links storage", () => {
    const { threads, receipt } = run([
      dyi("old.zip/messages/e2ee_cutover/a_9/message_1.json", ["A", "Me"], [m2, m1]),
      // Newer exports moved folders and media paths; the thread folder name stays the same.
      dyi("new.zip/your_facebook_activity/messages/e2ee_cutover/a_9/message_1.json", ["A", "Me"],
        [m3, { ...m2, photos: [{ uri: "messages/e2ee_cutover/a_9/photos/p.jpg" }] }, m1]),
      e2ee("storage/A_1.json", "A_1", ["A", "Me"], [{ senderName: "A", timestamp: T + 2000, text: "only in the newer download" }, { senderName: "A", timestamp: T + 9000, text: "encrypted" }]),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages.map((m) => m.text)).toEqual(["first", "second", "only in the newer download", "encrypted"]);
    expect(threads[0]!.duplicatesRemoved).toBe(3); // 2 from the second export, 1 cutover overlap
    expect(receipt.allOk).toBe(true);
  });

  it("merges two secure-storage downloads of one chat", () => {
    const a = { senderName: "A", timestamp: T, text: "hi" };
    const { threads, receipt } = run([
      e2ee("dl-1/A_1.json", "A_1", ["A", "Me"], [a]),
      e2ee("dl-2/A_1.json", "A_1", ["A", "Me"], [a, { senderName: "Me", timestamp: T + 5, text: "new" }]),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages.map((m) => m.text)).toEqual(["hi", "new"]);
    expect(receipt.allOk).toBe(true);
  });

  it("keeps a real repeat inside one file, and two different photos sent at the same time", () => {
    const same = { sender_name: "A", timestamp_ms: T, content: "ha" };
    const { threads } = run([
      dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [same, same]),
      dyi("x/messages/inbox/a_1/message_2.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T + 1, photos: [{ uri: "a.jpg" }] }]),
      dyi("x/messages/inbox/a_1/message_3.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T + 1, photos: [{ uri: "b.jpg" }] }]),
    ]);
    expect(threads[0]!.messages).toHaveLength(4);
    expect(threads[0]!.duplicatesRemoved).toBe(0);
  });
});

describe("loose files without folders", () => {
  it("keeps two different chats apart even when both files are called message_1.json", () => {
    const { threads } = run([
      dyi("message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T, content: "from A" }]),
      dyi("message_1.json", ["B", "Me"], [{ sender_name: "B", timestamp_ms: T, content: "from B" }]),
      dyi("export.zip/message_1.json", ["C", "Me"], [{ sender_name: "C", timestamp_ms: T, content: "from C" }]),
    ]);
    expect(threads.map((t) => t.title).sort()).toEqual(["A", "B", "C"]);
  });

  it("still joins the parts of one chat picked as loose files", () => {
    const { threads } = run([
      dyi("message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T, content: "one" }]),
      dyi("message_2.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T + 1, content: "two" }]),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages).toHaveLength(2);
  });
});

describe("second review probes", () => {
  const ha = { sender_name: "A", timestamp_ms: T, content: "ha" };

  it("keeps a real repeat that falls on both sides of a part-file boundary", () => {
    const { threads } = run([
      dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [ha]),
      dyi("x/messages/inbox/a_1/message_2.json", ["A", "Me"], [ha]),
    ]);
    expect(threads[0]!.messages).toHaveLength(2);
    expect(threads[0]!.duplicatesRemoved).toBe(0);
  });

  it("keeps two real repeats when two downloads split them into parts differently", () => {
    const { threads, receipt } = run([
      dyi("new/messages/inbox/a_1/message_1.json", ["A", "Me"], [ha]),
      dyi("new/messages/inbox/a_1/message_2.json", ["A", "Me"], [ha]),
      dyi("old/messages/inbox/a_1/message_1.json", ["A", "Me"], [ha, ha]),
    ]);
    expect(threads[0]!.messages).toHaveLength(2);
    expect(threads[0]!.duplicatesRemoved).toBe(2);
    expect(receipt.allOk).toBe(true);
  });

  it("does the same for secure-storage parts", () => {
    const a = { senderName: "A", timestamp: T, text: "ha" };
    const { threads } = run([
      e2ee("dl/A_1.json", "A_1", ["A", "Me"], [a]),
      e2ee("dl/A_2.json", "A_2", ["A", "Me"], [a]),
      e2ee("older/A_1.json", "A_1", ["A", "Me"], [a, a]),
    ]);
    expect(threads[0]!.messages).toHaveLength(2);
  });

  it("keeps a renamed copy in the same folder apart from a different chat", () => {
    const { threads } = run([
      dyi("chats/message_1.json", ["A", "Me"], [{ sender_name: "A", timestamp_ms: T, content: "from A" }]),
      dyi("chats/message_1 (1).json", ["B", "Me"], [{ sender_name: "B", timestamp_ms: T, content: "from B" }]),
    ]);
    expect(threads).toHaveLength(2);
  });

  it("keeps the newer download's copy, with its newer reactions", () => {
    const base = { sender_name: "A", timestamp_ms: T, content: "trip?" };
    const { threads } = run([
      dyi("a-old/messages/inbox/a_1/message_1.json", ["A", "Me"], [base]),
      dyi("z-new/messages/inbox/a_1/message_1.json", ["A", "Me"],
        [{ sender_name: "Me", timestamp_ms: T + 50, content: "yes" }, { ...base, reactions: [{ actor: "Me", reaction: "👍" }] }]),
    ]);
    const trip = threads[0]!.messages.find((m) => m.text === "trip?")!;
    expect(trip.reactions).toEqual([{ actor: "Me", reaction: "👍" }]);
  });
});


describe("folder names that change between exports", () => {
  const shared = { sender_name: "A", timestamp_ms: T, content: "same message" };

  it("joins two exports of one chat even when the thread folder was renamed, and still links storage", () => {
    const { threads, receipt } = run([
      dyi("old/messages/inbox/a_1234567890/message_1.json", ["A", "Me"], [shared]),
      dyi("new/your_facebook_activity/messages/e2ee_cutover/a_eoK-g8wEea/message_1.json", ["A", "Me"], [{ sender_name: "Me", timestamp_ms: T + 9, content: "newer" }, shared]),
      e2ee("storage/A_1.json", "A_1", ["A", "Me"], [{ senderName: "A", timestamp: T + 99, text: "encrypted" }]),
    ]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages.map((m) => m.text)).toEqual(["same message", "newer", "encrypted"]);
    expect(receipt.allOk).toBe(true);
  });

  it("keeps two chats apart when one message was forwarded to both", () => {
    const { threads } = run([
      dyi("x/messages/inbox/a_1/message_1.json", ["A", "Me"], [shared]),
      dyi("x/messages/inbox/group_2/message_1.json", ["A", "B", "Me"], [shared], "Group"),
    ]);
    expect(threads).toHaveLength(2);
  });

  it("keeps two chats with the same members apart when they share no message", () => {
    const { threads } = run([
      dyi("x/messages/inbox/g_1/message_1.json", ["A", "B", "Me"], [shared], "Trip"),
      dyi("x/messages/inbox/g_2/message_1.json", ["A", "B", "Me"], [{ sender_name: "B", timestamp_ms: T + 5, content: "other" }], "Work"),
    ]);
    expect(threads).toHaveLength(2);
  });
});
