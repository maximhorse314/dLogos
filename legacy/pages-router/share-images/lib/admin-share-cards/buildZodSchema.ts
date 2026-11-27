import { z, ZodTypeAny } from "zod";
import type { Binding } from "./types";
import { ALLOWED_URI_REGEXP } from "./constants";

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

function schemaForBinding(b: Binding): ZodTypeAny {
  switch (b.type) {
    case "number": {
      return z.coerce.number();
    }
    case "image": {
      // Required images must match the URL regex.
      // Optional images additionally accept "" (renders as empty src — the
      // template's CSS can hide that with `:where([src=""]) { display: none }`).
      const url = z.string().regex(ALLOWED_URI_REGEXP, "Invalid image URL");
      return b.required ? url : z.union([z.literal(""), url]);
    }
    case "color": {
      return z.string().regex(HEX_COLOR, "Invalid color");
    }
    case "html":
    case "text": {
      let s: z.ZodString = z.string();
      if (b.maxLength != null) s = s.max(b.maxLength);
      return s;
    }
  }
}

export function buildZodSchemaFromBindings(bindings: Binding[]) {
  const shape: Record<string, ZodTypeAny> = {};
  for (const b of bindings) {
    const base = schemaForBinding(b);
    shape[b.token] = b.required ? base : base.optional();
  }
  return z.object(shape).strict();
}
