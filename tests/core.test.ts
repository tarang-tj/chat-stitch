import { describe, expect, it } from "vitest";
import { repair } from "../src/mojibake";
import { detect, dyiFolder, toMs } from "../src/parse";
import { parseAll } from "../src/load";
import { stitch } from "../src/stitch";
import { coverage, hasFile, indexPaths } from "../src/coverage";
import { CUTOVER, fullExport, loadedMedia } from "./fixtures";

const load = () => {
  const l = parseAll(fullExport(), loadedMedia);
  return { ...l, threads: stitch(l.parts, l.repairsByFile) };
};
const byTitle = (title: string) => load().threads.find((t) => t.title === title)!;

describe("repair", () => {
  it("reverses Facebook's Latin-1 double encoding", () => {
    expect(repair("HÃ¤sti").text).toBe("Hästi");
    expect(repair("ð\u009f\u0098\u0086").text).toBe("😆");
  });
  it("leaves real Unicode and plain ASCII alone", () => {
    expect(repair("café ❤️").changed).toBe(false);
    expect(repair("hello").changed).toBe(false);
  });
  it("leaves genuine Latin-1 text that is not valid UTF-8 alone", () => {
    expect(repair("café")).toEqual({ text: "café", changed: false });
  });
});

describe("parse", () => {
  it("detects both formats by shape and ignores other JSON", () => {
    expect(detect({ participants: [{ name: "A" }], messages: [] })).toBe("dyi");
    expect(detect({ participants: ["A"], threadName: "A_1", messages: [] })).toBe("e2ee");
    expect(detect({ profile_v2: {} })).toBeNull();
  });
  it("normalizes seconds and milliseconds", () => {
    expect(toMs(1449259924)).toBe(1449259924000);
    expect(toMs(1449259924663)).toBe(1449259924663);
    expect(toMs("x")).toBe(0);
  });
  it("reads the DYI folder from the path", () => {
    expect(dyiFolder("a/messages/e2ee_cutover/x_1/message_1.json")).toBe("e2ee_cutover");
  });
  it("skips non-chat and broken JSON", () => {
    const l = load();
    expect(l.parts).toHaveLength(4);
    expect(l.skipped).toEqual(["broken.json"]);
  });
});

describe("stitch", () => {
  it("merges DYI and secure storage into one chat, oldest first", () => {
    const carol = byTitle("Carol Example");
    expect(carol.folders).toEqual(["e2ee_cutover", "secure_storage"]);
    expect(carol.messages.map((m) => m.text)).toEqual(["hi!", "lunch tomorrow?", "see you at the café", "", "great photo 📸", "great photo 📸"]);
  });
  it("drops the cutover overlap only across files, keeping real repeats", () => {
    const carol = byTitle("Carol Example");
    expect(carol.parsedCount).toBe(8);
    expect(carol.duplicatesRemoved).toBe(2);
    expect(carol.messages).toHaveLength(6);
    expect(carol.messages[2]!.source).toBe("dyi");
  });
  it("repairs garbled text and counts the repairs", () => {
    const bob = byTitle("Bob Example");
    expect(bob.messages[0]!.text).toBe("Tere ära, kuidas läheb?");
    expect(bob.messages[0]!.reactions[0]).toEqual({ actor: "Tee Jay", reaction: "😆" });
    expect(bob.textRepaired).toBe(3);
  });
  it("keeps calls, unsent messages, photos and links", () => {
    const bob = byTitle("Bob Example");
    expect(bob.messages.some((m) => m.callSeconds === 120)).toBe(true);
    expect(bob.messages.some((m) => m.unsent)).toBe(true);
    expect(bob.messages.flatMap((m) => m.attachments.map((a) => a.kind)).sort()).toEqual(["photo", "share"]);
  });
  it("orders chats newest first", () => {
    expect(load().threads.map((t) => t.title)[0]).toBe("Carol Example");
  });
});

describe("coverage", () => {
  it("shows each export's span and flags missing media", () => {
    const c = coverage(byTitle("Carol Example"), indexPaths(loadedMedia));
    expect(c.dyi?.last).toBe(CUTOVER - 1000);
    expect(c.e2ee?.first).toBe(CUTOVER + 3600000);
    expect(c.missingMedia).toBe(1);
    expect(c.mediaReferenced).toBe(2);
  });
  it("warns when an encrypted chat's secure-storage half is missing", () => {
    const l = parseAll(fullExport().filter((f) => !f.path.startsWith("secure_storage")));
    const carol = stitch(l.parts).find((t) => t.title === "Carol Example")!;
    expect(coverage(carol).warnings[0]).toMatch(/no secure-storage chat was matched/);
  });
  it("warns when only the encrypted half is loaded", () => {
    const l = parseAll(fullExport().filter((f) => f.path.startsWith("secure_storage")));
    expect(coverage(stitch(l.parts)[0]!).warnings[0]).toMatch(/Only the encrypted-storage part/);
  });
  it("does not warn on a plain inbox chat", () => {
    expect(coverage(byTitle('Weekend plans, "really"'), indexPaths(loadedMedia)).warnings).toEqual([]);
  });
  it("matches relative media URIs on the path tail", () => {
    expect(hasFile(indexPaths(["x/media/a.jpeg"]), "./media/a.jpeg")).toBe(true);
    expect(hasFile(indexPaths(["x/media/a.jpeg"]), "./media/b.jpeg")).toBe(false);
  });
});
