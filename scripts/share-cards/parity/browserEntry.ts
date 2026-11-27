/**
 * The browser half of parity.ts: bundled by esbuild and loaded into Chromium,
 * it draws a card with the app's own `renderCandidate` and hands back a PNG.
 */
import { renderCandidate } from "../../../lib/share-templates/render";
import type { CandidateData } from "../../../lib/share-templates/shared/types";

(window as unknown as { renderFixture: (item: CandidateData) => Promise<string> }).renderFixture = async (item) => {
  const canvas = document.createElement("canvas");
  await renderCandidate(canvas, item, "light", {
    // Same-origin fixtures, so a plain loader: nothing to proxy, nothing to taint.
    loadImage: (url) =>
      new Promise((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = url;
      }),
  });
  return canvas.toDataURL("image/png");
};
