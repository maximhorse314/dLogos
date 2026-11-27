/** Escapes `<` so JSON can sit inside a `<script>` tag (JSON-LD). Pure: App Router code imports it from here. */
export function escapeForScriptTag(json: string): string {
  return json.replace(/</g, "\\u003c");
}
