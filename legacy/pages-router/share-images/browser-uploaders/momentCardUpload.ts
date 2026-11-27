import { episodeApiFetch } from "@/hooks/episodeApi";

/**
 * Best-effort background render + upload of a moment quote card, so the
 * shared ?t= link's og preview upgrades from artwork to the card. Never
 * blocks or fails the share — all errors are swallowed (logged).
 */
export async function uploadMomentCard({
  el,
  episodeId,
  seconds,
}: {
  el: HTMLElement;
  episodeId: string;
  seconds: number;
}): Promise<void> {
  try {
    const { captureElement } = await import("@/lib/episodes/captureElement");
    const { dataUrl } = await captureElement(el, { format: "jpeg", jpegQuality: 0.88 });
    await episodeApiFetch(`/api/v2/episodes/${episodeId}/moment-card?t=${seconds}`, {
      method: "POST",
      body: JSON.stringify({ dataUrl }),
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[momentCard] background card upload failed", err);
  }
}
