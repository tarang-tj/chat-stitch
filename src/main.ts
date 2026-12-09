/** Wires the page together. Everything runs here in the browser; the page's CSP blocks all network requests. */
import "./style.css";
import type { Thread } from "./model";
import { expand, parseAll, type Loaded, type PickedFile } from "./load";
import { stitch } from "./stitch";
import { coverage, indexPaths } from "./coverage";
import { fullExport, loadedMedia } from "./sample";
import { byId, clear, h, plural } from "./ui/dom";
import { renderList, type Row } from "./ui/thread-list";
import { renderViewer } from "./ui/viewer";
import { buildDownload, renderReceipt, saveBytes } from "./ui/export-panel";

let rows: Row[] = [];
let selected: string | null = null;
let query = "";
let messagesRead = 0;
let loadToken = 0; // a newer load wins over a slower older one

const status = byId<HTMLParagraphElement>("status");
const results = byId<HTMLElement>("results");

function show(l: Loaded, label: string): void {
  const threads: Thread[] = stitch(l.parts, l.repairsByFile);
  const index = l.paths.size ? indexPaths(l.paths) : null;
  const skipped = l.skipped;
  messagesRead = l.messagesRead;
  rows = threads.map((thread) => ({ thread, cov: coverage(thread, index) }));
  selected = rows[0]?.thread.key ?? null;
  query = "";
  byId<HTMLInputElement>("search").value = "";
  clear(byId("receipt"));
  results.hidden = rows.length === 0;
  const kept = threads.reduce((n, t) => n + t.messages.length, 0);
  const dupes = threads.reduce((n, t) => n + t.duplicatesRemoved, 0);
  const fixed = threads.reduce((n, t) => n + t.textRepaired, 0);
  const warned = rows.filter((r) => r.cov.warnings.length).length;
  status.textContent = rows.length
    ? `${label}: ${plural(rows.length, "chat")}, ${plural(kept, "message")} kept, ${plural(dupes, "overlapping message")} removed, ${plural(fixed, "garbled field")} repaired, ${plural(warned, "chat")} with warnings.` +
      (skipped.length ? ` Skipped ${plural(skipped.length, "unreadable file")}.` : "")
    : `${label}: no Messenger chats found. Pick the folder or zip from Facebook's "Download your information", or the files from Messenger's encrypted message storage.`;
  redraw();
}

function redraw(): void {
  renderList(byId("threads"), rows, selected, (key) => {
    selected = key;
    redraw();
  });
  renderViewer(byId("viewer"), rows.find((r) => r.thread.key === selected) ?? null, query);
}

async function load(picked: PickedFile[], label: string): Promise<void> {
  const token = ++loadToken;
  status.textContent = `Reading ${plural(picked.length, "file")} in your browser...`;
  try {
    const { files, paths } = await expand(picked);
    if (token !== loadToken) return;
    show(parseAll(files, paths), label);
  } catch (e) {
    if (token === loadToken) status.textContent = `Could not read those files: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function fromFileList(list: FileList | null): PickedFile[] {
  return [...(list ?? [])].map((f) => ({
    path: f.webkitRelativePath || f.name,
    name: f.name,
    bytes: async () => new Uint8Array(await f.arrayBuffer()),
  }));
}

for (const id of ["pick-folder", "pick-files"]) {
  const input = byId<HTMLInputElement>(id);
  input.addEventListener("change", () => void load(fromFileList(input.files), "Your files"));
}

const drop = byId<HTMLElement>("drop");
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  void load(fromFileList(e.dataTransfer?.files ?? null), "Your files");
});

function loadSample(): void {
  loadToken++;
  show(parseAll(fullExport(), loadedMedia), "Sample data (invented)");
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
    if (receipt.allOk) saveBytes(zip, "chat-stitch.zip");
    else out.append(h("p", { class: "warning" }, "The download was held back because the check failed."));
  } catch (e) {
    clear(out);
    out.append(h("p", { class: "warning" }, `Could not build the download (${e instanceof Error ? e.message : String(e)}). Very large exports can run out of browser memory; try loading fewer chats at once.`));
  }
});

// A shareable demo link: /#sample opens with the invented sample already loaded.
if (location.hash === "#sample") loadSample();
