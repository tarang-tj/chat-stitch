/** Wires the page together. Everything runs here in the browser; the page's CSP blocks all network requests. */
import "./style.css";
import { expand, parseAll, type Loaded, type PickedFile } from "./load";
import type { InputFile } from "./model";
import { stitch } from "./stitch";
import { coverage, indexPaths } from "./coverage";
import { fullExport, loadedMedia } from "./sample";
import { byId, clear, h, plural } from "./ui/dom";
import { renderList, type Row } from "./ui/thread-list";
import { renderViewer } from "./ui/viewer";
import { buildDownload, renderReceipt, saveBytes } from "./ui/export-panel";
import { renderTotals, statusLine, summarize } from "./ui/summary";
import { setStep } from "./ui/steps";

type Slot = "dyi" | "e2ee";

let rows: Row[] = [];
let selected: string | null = null;
let query = "";
let messagesRead = 0;
let loadToken = 0; // a newer load wins over a slower older one
/** What was picked in each slot. Picking again in a slot replaces that slot only; both are read together. */
const picked: Record<Slot, PickedFile[]> = { dyi: [], e2ee: [] };

const status = byId<HTMLParagraphElement>("status");
const results = byId<HTMLElement>("results");

function show(l: Loaded, label: string): void {
  const index = l.paths.size ? indexPaths(l.paths) : null;
  messagesRead = l.messagesRead;
  rows = stitch(l.parts, l.repairsByFile).map((thread) => ({ thread, cov: coverage(thread, index), index }));
  selected = rows[0]?.thread.key ?? null;
  query = "";
  byId<HTMLInputElement>("search").value = "";
  clear(byId("receipt"));
  results.hidden = rows.length === 0;
  const totals = summarize(rows, messagesRead);
  renderTotals(byId("totals"), totals);
  status.textContent = rows.length
    ? statusLine(label, totals, l.skipped.length)
    : `${label}: no Messenger chats found. Pick the folder or zip from Facebook's "Download your information", or the files from Messenger's encrypted message storage.`;
  setStep(rows.length ? 1 : 0);
  redraw();
}

/** Each slot reports how many chat files of each format were recognized in everything loaded. */
function slotStatus(l: Loaded | null, sample = false): void {
  const found = (s: Slot) => (l ? l.parts.filter((p) => p.source === s).length : 0);
  for (const s of ["dyi", "e2ee"] as const) {
    const what = s === "dyi" ? "Facebook-export" : "encrypted-storage";
    const text = sample
      ? `Invented sample loaded: ${plural(found(s), `${what} chat file`)}.`
      : picked[s].length
        ? `${plural(picked[s].length, "file")} picked. ${plural(found(s), `${what} chat file`)} found across both slots.`
        : "Nothing loaded yet. You can also drop files here.";
    byId(`slot-${s}-status`).textContent = text;
  }
}

function redraw(): void {
  renderList(byId("threads"), rows, selected, (key) => {
    selected = key;
    redraw();
  });
  renderViewer(byId("viewer"), rows.find((r) => r.thread.key === selected) ?? null, query);
}

async function loadSlots(slot: Slot): Promise<void> {
  const token = ++loadToken;
  const all = [...picked.dyi, ...picked.e2ee];
  status.textContent = `Reading ${plural(all.length, "file")} in your browser...`;
  try {
    const { files, paths } = await expand(all);
    if (token !== loadToken) return;
    const l = parseAll(sameContentOnce(files), paths);
    slotStatus(l);
    show(l, "Your files");
  } catch (e) {
    if (token !== loadToken) return;
    // Drop the slot that failed so later picks in the other slot are not blocked by it.
    picked[slot] = [];
    const why = e instanceof Error ? e.message : String(e);
    status.textContent = `Could not read those files: ${why}`;
    byId(`slot-${slot}-status`).textContent = `Could not read what was picked here (${why}). Pick again.`;
  }
}

/**
 * A JSON file whose text is identical to one already read is the same file picked twice
 * (for example once inside a zip and once from a folder), so it is read once.
 * Files that only share a name but differ in content are both kept.
 */
function sameContentOnce(files: InputFile[]): InputFile[] {
  const seen = new Set<string>();
  return files.filter((f) => !seen.has(f.text) && Boolean(seen.add(f.text)));
}

function fromFileList(list: FileList | null): PickedFile[] {
  return [...(list ?? [])].map((f) => ({
    path: f.webkitRelativePath || f.name,
    name: f.name,
    bytes: async () => new Uint8Array(await f.arrayBuffer()),
  }));
}

function pick(slot: Slot, list: FileList | null): void {
  const files = fromFileList(list);
  if (!files.length) return;
  picked[slot] = files;
  void loadSlots(slot);
}

for (const slot of ["dyi", "e2ee"] as const) {
  for (const kind of ["folder", "files"]) {
    const input = byId<HTMLInputElement>(`pick-${slot}-${kind}`);
    input.addEventListener("change", () => {
      pick(slot, input.files);
      input.value = ""; // so picking the same file again still fires a change
    });
  }
  const box = byId<HTMLElement>(`slot-${slot}`);
  box.addEventListener("dragover", (e) => {
    e.preventDefault();
    box.classList.add("over");
  });
  box.addEventListener("dragleave", () => box.classList.remove("over"));
  box.addEventListener("drop", (e) => {
    e.preventDefault();
    box.classList.remove("over");
    pick(slot, e.dataTransfer?.files ?? null);
  });
}

function loadSample(): void {
  loadToken++;
  picked.dyi = [];
  picked.e2ee = [];
  const l = parseAll(fullExport(), loadedMedia);
  slotStatus(l, true);
  show(l, "Sample data (invented)");
}

byId("load-sample").addEventListener("click", loadSample);

byId<HTMLInputElement>("search").addEventListener("input", (e) => {
  query = (e.target as HTMLInputElement).value;
  renderViewer(byId("viewer"), rows.find((r) => r.thread.key === selected) ?? null, query);
});

byId("download").addEventListener("click", () => {
  const out = byId("receipt");
  try {
    const { zip, receipt } = buildDownload(rows.map((r) => r.thread), messagesRead);
    renderReceipt(out, receipt);
    if (receipt.allOk) {
      saveBytes(zip, "chat-stitch.zip");
      setStep(2, true);
    } else {
      setStep(2);
      out.append(h("p", { class: "warning" }, "The download was held back because the check failed."));
    }
  } catch (e) {
    clear(out);
    out.append(h("p", { class: "warning" }, `Could not build the download (${e instanceof Error ? e.message : String(e)}). Very large exports can run out of browser memory; try loading fewer chats at once.`));
  }
});

// A shareable demo link: /#sample opens with the invented sample already loaded.
if (location.hash === "#sample") loadSample();
