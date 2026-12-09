/**
 * Synthetic exports in the two documented Messenger shapes (see docs/formats.md).
 * Names and messages are invented. Garbled text is written as the literal \u00XX escapes
 * Facebook emits, not produced by our own code, so the repair tests are not circular.
 */
import type { InputFile } from "./model";

// 2024-03-01 00:00 UTC; the "cutover" to encryption for Carol's chat.
export const CUTOVER = 1709251200000;

/** DYI 1:1 chat with Bob, newest first as Facebook writes it. */
export const dyiBob = String.raw`{
  "participants": [{"name": "Bob Example"}, {"name": "Tee Jay"}],
  "messages": [
    {"sender_name": "Tee Jay", "timestamp_ms": 1449260002000, "content": "", "call_duration": 120, "type": "Call"},
    {"sender_name": "Bob Example", "timestamp_ms": 1449260001000, "is_unsent": true, "type": "Generic"},
    {"sender_name": "Tee Jay", "timestamp_ms": 1449260000000, "type": "Share", "share": {"link": "https://example.com/event"}},
    {"sender_name": "Bob Example", "timestamp_ms": 1449259999999, "type": "Generic",
     "photos": [{"uri": "messages/inbox/bobexample_1/photos/abc.jpg", "creation_timestamp": 1449259999}]},
    {"sender_name": "Tee Jay", "timestamp_ms": 1449259938077, "content": "HÃ¤sti! :)", "type": "Generic"},
    {"sender_name": "Bob Example", "timestamp_ms": 1449259924663, "content": "Tere Ã¤ra, kuidas lÃ¤heb?", "type": "Generic",
     "reactions": [{"reaction": "ð\u009f\u0098\u0086", "actor": "Tee Jay"}]}
  ],
  "title": "Bob Example",
  "is_still_participant": true,
  "thread_path": "inbox/bobexample_1"
}`;

/** DYI part of Carol's chat: history up to the switch to encryption. */
export const dyiCarol = String.raw`{
  "participants": [{"name": "Carol Example"}, {"name": "Tee Jay"}],
  "messages": [
    {"sender_name": "Carol Example", "timestamp_ms": ${CUTOVER - 1000}, "content": "see you at the cafÃ©", "type": "Generic"},
    {"sender_name": "Tee Jay", "timestamp_ms": ${CUTOVER - 60000}, "content": "lunch tomorrow?", "type": "Generic"},
    {"sender_name": "Carol Example", "timestamp_ms": ${CUTOVER - 86400000}, "content": "hi!", "type": "Generic"}
  ],
  "title": "Carol Example",
  "thread_path": "e2ee_cutover/carolexample_2"
}`;

/** Secure-storage part of Carol's chat: repeats the last two DYI messages, then goes on. */
export const e2eeCarol = String.raw`{
  "participants": ["Carol Example", "Tee Jay"],
  "threadName": "Carol Example_1",
  "messages": [
    {"senderName": "Tee Jay", "timestamp": ${CUTOVER - 60000}, "text": "lunch tomorrow?", "type": "text", "isUnsent": false, "media": [], "reactions": []},
    {"senderName": "Carol Example", "timestamp": ${CUTOVER - 1000}, "text": "see you at the café", "type": "text", "isUnsent": false, "media": [], "reactions": []},
    {"senderName": "Carol Example", "timestamp": ${CUTOVER + 3600000}, "text": "", "type": "media", "isUnsent": false,
     "media": [{"uri": "./media/a1.jpeg"}, {"uri": "./media/missing.jpeg"}], "reactions": [{"reaction": "❤️", "actor": "Tee Jay"}]},
    {"senderName": "Tee Jay", "timestamp": ${CUTOVER + 7200000}, "text": "great photo 📸", "type": "text", "isUnsent": false, "media": [], "reactions": []},
    {"senderName": "Tee Jay", "timestamp": ${CUTOVER + 7200000}, "text": "great photo 📸", "type": "text", "isUnsent": false, "media": [], "reactions": []}
  ]
}`;

/** Group chat present only in DYI, outside e2ee_cutover: no warning expected. */
export const dyiGroup = String.raw`{
  "participants": [{"name": "Bob Example"}, {"name": "Carol Example"}, {"name": "Tee Jay"}],
  "messages": [
    {"sender_name": "Carol Example", "timestamp_ms": 1600000000000, "content": "=SUM(A1:A9) is not a formula here", "type": "Generic"}
  ],
  "title": "Weekend plans, \"really\"",
  "thread_path": "inbox/weekendplans_3"
}`;

export const profile = `{"profile_v2": {"name": {"full_name": "Tee Jay"}}}`;

export function fullExport(): InputFile[] {
  return [
    { path: "facebook-teejay/your_facebook_activity/messages/inbox/bobexample_1/message_1.json", text: dyiBob },
    { path: "facebook-teejay/your_facebook_activity/messages/e2ee_cutover/carolexample_2/message_1.json", text: dyiCarol },
    { path: "facebook-teejay/your_facebook_activity/messages/inbox/weekendplans_3/message_1.json", text: dyiGroup },
    { path: "facebook-teejay/personal_information/profile_information/profile_information.json", text: profile },
    { path: "secure_storage/Carol Example_1.json", text: e2eeCarol },
    { path: "broken.json", text: "{not json" },
  ];
}

export const loadedMedia = new Set([
  "facebook-teejay/your_facebook_activity/messages/inbox/bobexample_1/photos/abc.jpg",
  "secure_storage/media/a1.jpeg",
]);
