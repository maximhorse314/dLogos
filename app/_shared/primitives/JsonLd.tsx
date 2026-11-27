import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";

/**
 * A JSON-LD block as server markup — the App Router counterpart of the Pages
 * `JsonLdScript` (which renders through `next/head`, Pages-only). Rendered in
 * the page body; crawlers read JSON-LD wherever it sits in the document.
 */
export function JsonLd({ graph }: { graph: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(graph)) }} />;
}
