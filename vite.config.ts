import { defineConfig } from "vitest/config";
import { injectCsp } from "./csp";

export default defineConfig({
  base: "./",
  plugins: [{ name: "chat-stitch-csp", apply: "build", transformIndexHtml: (html) => injectCsp(html) }],
  build: { target: "es2022", sourcemap: false },
  test: { include: ["tests/**/*.test.ts"] },
});
