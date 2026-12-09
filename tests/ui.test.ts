// @vitest-environment happy-dom
/** Loads the real index.html body and main.ts, then drives the page like a user would. */
import { beforeAll, describe, expect, it } from "vitest";
import page from "../index.html?raw";

beforeAll(async () => {
  document.body.innerHTML = page.slice(page.indexOf("<body>") + 6, page.indexOf("<script"));
  await import("../src/main");
});

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

describe("page", () => {
  it("starts with results hidden", () => {
    expect(($("#results") as HTMLElement).hidden).toBe(true);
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
});
