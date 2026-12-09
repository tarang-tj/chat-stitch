/**
 * Content Security Policy for the built page. Chat Stitch never talks to a server:
 * connect-src 'none' means the browser itself refuses any network request the page tries.
 * Not injected in dev, where Vite needs inline styles and HMR.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function injectCsp(html: string): string {
  if (html.includes("Content-Security-Policy")) return html;
  return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
}
