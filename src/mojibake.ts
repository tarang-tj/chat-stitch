/**
 * Facebook's JSON exports store UTF-8 text as if each byte were a Latin-1 character,
 * so "ä" arrives as "Ã¤" and emoji arrive as "ð\u009f\u0098\u0086". This reverses that.
 */

const strictUtf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * Returns the repaired string and whether it changed.
 * Text that already holds characters above U+00FF is real Unicode and is left alone.
 * Text whose bytes are not valid UTF-8 (a genuine "café") is also left alone.
 */
export function repair(s: string): { text: string; changed: boolean } {
  let needsWork = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0xff) return { text: s, changed: false };
    if (c >= 0x80) needsWork = true;
  }
  if (!needsWork) return { text: s, changed: false };
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  try {
    const fixed = strictUtf8.decode(bytes);
    return { text: fixed, changed: fixed !== s };
  } catch {
    return { text: s, changed: false };
  }
}

/** Convenience for fields where the change flag does not matter. */
export function fix(s: unknown): string {
  return typeof s === "string" ? repair(s).text : "";
}
