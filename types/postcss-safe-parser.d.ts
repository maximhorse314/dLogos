declare module "postcss-safe-parser" {
  import type { Root } from "postcss";
  function safeParser(css: string): Root;
  export = safeParser;
}
