"use client";

import dynamic from "next/dynamic";

/*
 * THE STEP ISLANDS, EACH ITS OWN CHUNK.
 *
 * A client component a Server Component imports joins the route's entry JS —
 * and `next/dynamic` called from a Server Component does not split it (verified
 * on next@14.2.35: every island landed in `page.js`). Called from a Client
 * Component it does. So the server steps import from here, and a fan on the
 * picker never downloads the rally step's share/canvas code or the comment
 * step's commit path. All still server-rendered (`ssr` stays on).
 */
const pickerStage = () => import("./PickerStage");
export const PickerStage = dynamic(() => pickerStage().then((m) => m.PickerStage));

/**
 * Loads the picker's chunk ahead of a tap (the root's shell prefetch, after `/nominate`'s shell):
 * the picker is the step's whole frame, so it has no `loading` to commit behind, and a tap into the
 * flow would otherwise wait for this chunk with the progress bar showing. The same `import()` as
 * `PickerStage`'s, so it is the same chunk.
 */
export function warmPickerStage() {
  void pickerStage();
}
export const NextUpDeck = dynamic(() => import("./NextUpDeck").then((m) => m.NextUpDeck));
