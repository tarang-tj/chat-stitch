# Export formats and sources

Meta does not publish a schema for either download. The shapes below come from open-source importers that read real exports, checked on 2026-12-08. Treat them as observed, not guaranteed.

## Why there are two downloads

- Meta retired the Messenger desktop apps on December 15, 2025 and began redirecting messenger.com to facebook.com/messages in April 2026 (news coverage of the Messenger Help Center notice, for example [PiunikaWeb, 2026-02-17](https://piunikaweb.com/2026/02/17/meta-messenger-com-shutdown-april-2026/)).
- Personal Messenger chats have been end-to-end encrypted since late 2023. Facebook's "Download your information" (DYI) export holds a chat only up to its switch to encryption; the rest is in the Messenger app's encrypted message storage, downloaded separately.

## DYI (Download your information, JSON)

```
messages/{inbox,archived_threads,filtered_threads,message_requests,e2ee_cutover}/<thread>/message_N.json
{ "participants": [{"name": ...}], "title": ..., "thread_path": ...,
  "messages": [{"sender_name", "timestamp_ms", "content", "type", "reactions": [{"reaction","actor"}],
                "photos"|"videos"|"audio_files"|"gifs"|"files": [{"uri"}], "sticker", "share": {"link"},
                "is_unsent", "call_duration"}] }
```

Strings are UTF-8 bytes written as Latin-1 escapes ("Ã¤" for "ä"). Messages are newest first.

## Encrypted message storage

```
<Name>_N.json + media/<file>
{ "participants": ["Name", ...], "threadName": "Name_N",
  "messages": [{"senderName", "timestamp", "text", "type": "text"|"media",
                "media": [{"uri": "./media/x.jpeg"}], "reactions": [...], "isUnsent"}] }
```

## How Chat Stitch merges them

- Format is detected by shape, so profile and settings JSON in the same download is skipped.
- Parts are grouped by each export's own thread identity: the DYI thread folder name (the same in every download of that chat), or the secure-storage thread name without its `_N` suffix. DYI files picked loose, with no thread folder, are grouped by title and members, so two different `message_1.json` files stay apart. Folder and thread names are not documented as stable between exports (suffixes seen in the wild are all digits in some exports and letters and digits in others), so two groups of the same format are also joined when they have the same members and share at least one identical timestamped message.
- A DYI chat and a secure-storage chat are linked only when the match is unique: first by participant set (names normalized to NFC, case-insensitive), then by title, for storage files that leave the account owner out. Ambiguous matches and chats with deleted accounts ("Facebook user") stay separate.
- A message is overlap only when the same sender, millisecond time, text and attachment count appear in both formats. The DYI copy is kept. Messages with an unknown time are never treated as overlap.
- The same chat loaded from two downloads of the same format (an older and a newer export) is merged: each identical message (same sender, time, text, attachment file names, unsent flag and call length) is kept as many times as the one download holding the most copies of it, so a message really sent twice stays twice even when a download splits it across part files. The newest download's copies are kept (newest by its latest message), and every dropped copy is counted as overlap.
- Times under 10^11 are read as seconds; missing, negative or impossible times show as "unknown time".
- DYI repair applies only to DYI text; secure storage is already real Unicode.

## The check before download

1. Accounting: messages read from every chat file = messages kept + overlap removed, per chat and in total.
2. Read-back: the CSV (counted by `thread_id`) and the JSON are parsed again; each chat must come back with the same count and the same fingerprint over (sender, time, text, attachment count).
If either fails, the zip is not offered.

## Known limits

- If a chat's members changed between the two downloads, the halves are not linked; the older half shows a warning saying so.
- Two different secure-storage chats with the same thread name (two people with the same name) are grouped as one chat.
- When the same chat is loaded twice, reactions are not compared; the newest download's reactions are kept.
- A DYI file counts as part of a thread folder only when it is named `message_N.json`; renamed copies (`message_1 (1).json`) are grouped by title and members.
- Overlap matching is exact to the millisecond. If the two downloads ever disagree on a time, both copies are kept and show in the counts.
- Zip files are read into memory, and exports are built on the main thread. For very large accounts, unzip first and choose the folder; only JSON is read, media is only listed.
- Not yet run against a real export from a real account. The tests use invented data in the documented shapes (`src/sample.ts`), plus one regression test per code-review finding.

## Sources

- Lauri-Nomme/fbarchive (MIT), `import_fb.py` docstring and `sample_export/`: both formats, mojibake repair, participant-based merge.
- NotYuSheng/Doppelganger PR #61: shape-based detection, (sender, ms, text) de-duplication across e2ee_cutover and secure storage.
- Stack Overflow 50008296 "Facebook JSON badly encoded": the Latin-1 / UTF-8 repair.
