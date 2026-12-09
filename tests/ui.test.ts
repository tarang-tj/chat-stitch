// @vitest-environment happy-dom
/** Loads the real index.html body and main.ts, then drives the page like a user would. */
import { beforeAll, describe, expect, it } from "vitest";
import page from "../index.html?raw";
import { fullExport } from "../src/sample";
import { strToU8, zipSync } from "fflate";

beforeAll(async () => {
  document.body.innerHTML = page.slice(page.indexOf("<body>") + 6, page.indexOf("<script"));
  await import("../src/main");
});

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

describe("page", () => {
  it("starts with results hidden and the rail on Load", () => {
    expect(($("#results") as HTMLElement).hidden).toBe(true);
    expect($("#step-load").getAttribute("aria-current")).toBe("step");
  });

  it("loads the sample and lists stitched chats with a summary", () => {
    $("#load-sample").click();
    expect($("#results").hidden).toBe(false);
    expect($("#status").textContent).toContain("3 chats, 13 messages kept, 2 overlapping messages removed, 4 garbled fields repaired");
    expect($$(".thread-title").map((e) => e.textContent)).toEqual(["Carol Example", 'Weekend plans, "really"', "Bob Example"]);
  });

  it("marks where the chat switched to encryption and flags missing media", () => {
    expect($$(".divider.switch")).toHaveLength(1);
    expect($("#viewer").textContent).toContain("1 of 2 photos, videos or files are referenced but were not in what you loaded");
  });

  it("switches chats and shows repaired text as text", () => {
    $$(".thread").find((b) => b.textContent?.includes("Bob Example"))!.click();
    expect($("#viewer h2").textContent).toBe("Bob Example");
    expect($("#viewer").textContent).toContain("Tere ära, kuidas läheb?");
  });

  it("searches within the open chat", () => {
    const s = $("#search") as HTMLInputElement;
    s.value = "hästi";
    s.dispatchEvent(new Event("input"));
    expect($$(".msg")).toHaveLength(1);
    expect($("#viewer").textContent).toContain('1 match for "hästi"');
  });

  it("runs the read-back check before download", () => {
    // Blob URLs are not needed for the check itself; stub them so the save step does not throw.
    URL.createObjectURL = () => "blob:test";
    URL.revokeObjectURL = () => undefined;
    $("#download").click();
    expect($("#receipt .ok").textContent).toContain("15 messages read from your files = 13 kept + 2 overlap removed, and all 3 chats came back from the CSV and the JSON unchanged");
    expect($$("#receipt tbody tr")).toHaveLength(3);
  });

  it("ticks the rail after a passing check", () => {
    expect($$(".steps li").map((li) => li.dataset.state)).toEqual(["done", "done", "done"]);
  });
});

describe("design pass: slots, tags, coverage, missing media, totals", () => {
  it("moves the rail to Check on load and resets the receipt", () => {
    $("#load-sample").click();
    expect($$(".steps li").map((li) => li.dataset.state)).toEqual(["done", "current", "todo"]);
    expect($("#step-check").getAttribute("aria-current")).toBe("step");
    expect($("#receipt").textContent).toBe("");
  });

  it("tags each chat by source and lists overlap and missing media under it", () => {
    const carol = $$(".thread").find((b) => b.textContent?.includes("Carol Example"))!;
    expect([...carol.querySelectorAll(".tag")].map((t) => t.className)).toEqual(["tag dyi", "tag e2ee"]);
    expect(carol.textContent).toContain("2 overlap removed");
    expect(carol.textContent).toContain("1 missing photo or file");
    const bob = $$(".thread").find((b) => b.textContent?.includes("Bob Example"))!;
    expect(bob.querySelectorAll(".tag.e2ee")).toHaveLength(0);
    expect(bob.textContent).not.toContain("missing");
  });

  it("says dates are UTC, bands the switch, locks encrypted messages, and flags the missing file in its bubble", () => {
    $$(".thread").find((b) => b.textContent?.includes("Carol Example"))!.click();
    expect($("#viewer .coverage").textContent).toContain("Media found: 1 of 2 · Dates in UTC");
    expect($("#viewer .divider.switch").textContent).toContain("Switched to end-to-end encryption here");
    expect($$("#viewer .msg.e2ee .lock").length).toBe($$("#viewer .msg.e2ee").length);
    expect($$("#viewer .msg.dyi .lock")).toHaveLength(0);
    const missing = $$("#viewer .missing");
    expect(missing).toHaveLength(1);
    expect(missing[0]!.closest(".msg")).not.toBeNull();
  });

  it("shows the same totals in the strip as in the status line", () => {
    const cells = $$("#totals div").map((d) => d.textContent);
    expect(cells).toEqual(["3chats", "15messages read", "13kept", "2overlap removed", "4text fields repaired", "1chat with warnings"]);
    expect($("#status").textContent).toContain("3 chats, 13 messages kept, 2 overlapping messages removed, 4 garbled fields repaired, 1 chat with warnings");
  });

  it("reads both slots together, and a file picked in both is counted once", async () => {
    // Each File keeps its export path, as a folder pick would report it.
    const files = fullExport().map((f) => {
      const file = new File([f.text], f.path.split("/").pop()!, { type: "application/json" });
      return Object.defineProperty(file, "webkitRelativePath", { value: f.path });
    });
    const dyi = files.filter((f) => f.name.startsWith("message_") || f.name === "broken.json");
    const e2ee = files.filter((f) => f.name.startsWith("Carol"));
    const setFiles = (id: string, list: File[]) => {
      const input = $(id) as HTMLInputElement;
      Object.defineProperty(input, "files", { value: list, configurable: true });
      input.dispatchEvent(new Event("change"));
    };
    const settled = async () => {
      for (let i = 0; i < 50 && !$("#status").textContent?.startsWith("Your files"); i++) await new Promise((r) => setTimeout(r, 10));
    };
    setFiles("#pick-dyi-folder", dyi);
    await settled();
    expect($("#slot-dyi-status").textContent).toContain("3 Facebook-export chat files found");
    expect($$(".thread")).toHaveLength(3);
    expect($("#status").textContent).toContain("Skipped 1 unreadable file");

    $("#status").textContent = "";
    setFiles("#pick-e2ee-files", [...e2ee, ...e2ee]);
    await settled();
    expect($("#slot-e2ee-status").textContent).toContain("1 encrypted-storage chat file found");
    expect($("#status").textContent).toContain("3 chats, 13 messages kept, 2 overlapping messages removed");
    expect($$("#totals div")[1]!.textContent).toBe("15messages read");
  });

  const setFiles = (id: string, list: File[]) => {
    const input = $(id) as HTMLInputElement;
    Object.defineProperty(input, "files", { value: list, configurable: true });
    input.dispatchEvent(new Event("change"));
  };
  const waitFor = async (prefix: string) => {
    for (let i = 0; i < 50 && !$("#status").textContent?.startsWith(prefix); i++) await new Promise((r) => setTimeout(r, 10));
  };
  const storageFiles = () => fullExport().filter((f) => f.path.includes("secure_storage")).map((f) => new File([f.text], f.path.split("/").pop()!));

  it("counts a chat once when it is loaded both as a zip and as loose files (review finding 1)", async () => {
    const zipped = zipSync(Object.fromEntries(fullExport().map((f) => [f.path, strToU8(f.text)])));
    $("#status").textContent = "";
    setFiles("#pick-dyi-files", [new File([zipped], "facebook-export.zip", { type: "application/zip" })]);
    setFiles("#pick-e2ee-files", storageFiles());
    await waitFor("Your files");
    expect($("#status").textContent).toContain("3 chats, 13 messages kept, 2 overlapping messages removed");
    expect($$("#totals div")[1]!.textContent).toBe("15messages read");
  });

  it("recovers after a slot fails to read (review finding 2)", async () => {
    $("#status").textContent = "";
    setFiles("#pick-dyi-files", [new File([new Uint8Array([1, 2, 3, 4])], "broken.zip", { type: "application/zip" })]);
    await waitFor("Could not read");
    expect($("#slot-dyi-status").textContent).toContain("Could not read what was picked here");
    $("#status").textContent = "";
    setFiles("#pick-e2ee-files", storageFiles());
    await waitFor("Your files");
    expect($("#status").textContent).toContain("Your files: 1 chat,");
  });
});
