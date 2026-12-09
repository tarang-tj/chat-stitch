# Chat Stitch

Put your Facebook Messenger history back together, in your browser.

Since Messenger moved personal chats to end-to-end encryption, your history comes in two downloads: Facebook's **Download your information** export holds each chat up to the switch, and the newer part is only in Messenger's **encrypted message storage**. With messenger.com and the desktop apps retired, those downloads are how most people keep their chats.

Chat Stitch:

- **Merges** both downloads into one conversation per chat, oldest first, and marks where the chat switched to encryption.
- **Repairs** the garbled accents and emoji in Facebook's JSON ("HÃ¤sti" becomes "Hästi").
- **Removes the overlap** between the two downloads, and the repeats when you load the same chat from an older and a newer download, without dropping messages you really sent twice.
- **Warns** when a chat is only half there: an encrypted chat with no secure-storage file, storage with no older history, or photos the messages point to that were not in what you loaded.
- **Exports** one zip: a Markdown transcript per chat, every message in a CSV that opens cleanly in Excel, and a JSON archive.
- **Reads the exports back** before saving and compares every chat's message count and fingerprint. If anything differs, the download is held back.

Nothing leaves the tab. The built page carries a Content Security Policy with `connect-src 'none'`, so the browser itself refuses any network request.

![Chat Stitch with the invented sample loaded: three chats, one stitched across both exports, with the switch to encryption marked](docs/screenshot.png)

Try it: [tarangj.com/chat-stitch](https://tarangj.com/chat-stitch/) · with invented sample data: [tarangj.com/chat-stitch/#sample](https://tarangj.com/chat-stitch/#sample)

## Develop

```
npm install
npm run dev
npm test          # 63 tests: repair, parsing, merge, coverage, exports, read-back, page, review regressions
npm run build     # tsc --noEmit, then vite build
sh scripts/check-build.sh   # build, then confirm the CSP and no source maps
```

Vite + strict TypeScript, no framework. One runtime dependency, [fflate](https://github.com/101arrowz/fflate), for zip reading and writing.

## How it works

`src/parse.ts` detects each JSON file's format by shape and normalizes it. `src/mojibake.ts` repairs text. `src/stitch.ts` merges parts by participant set and removes cross-file duplicates. `src/coverage.ts` reports what each chat covers and what may be missing. `src/exporters.ts` writes the files and `src/receipt.ts` reads them back. Format notes and sources: [docs/formats.md](docs/formats.md).

## Status

Tested on invented data built to the documented formats. Not yet run on a real export; if yours trips it, open an issue with the shape (not the content) of the file.

Independent project, not affiliated with Meta. MIT license.
