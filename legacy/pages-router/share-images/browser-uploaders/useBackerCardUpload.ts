import { useEffect, useRef } from "react";

/**
 * Puts the fan's rendered backer card where the unfurl can find it.
 *
 * ONE PATH, THE ONE THE BOOST CARD ALREADY USES: POST the JPEG to
 * `/api/v2/share-image/upload` with `templateType: "guest"` and the card's own
 * `templateParam`, which the route turns into
 * `share/guest/{slug}/{param}.jpg` — the exact object the guest page's og:image
 * chain HEAD-checks when a link arrives carrying `?t={param}`. No new route, no
 * new table, no migration.
 *
 * FIRE AND FORGET, DELIBERATELY. Nothing the fan does waits on this: they are
 * looking at the card already (the deck drew it locally), and the recipient's
 * crawler fetches seconds to minutes later. A failed upload costs the
 * personalized unfurl and nothing else — the page falls back through its
 * ordinary variant chain to the default card.
 *
 * ONCE PER VARIANT, tracked in a ref as "the variant last sent for this param".
 * The deck re-renders on every keystroke in the message box and on every query
 * refetch; without this the same image would be re-uploaded on each one. The
 * param is keyed on the fan's invite code, so it is one object per fan per
 * family, and the link points at that ONE object — so whenever the card under
 * the param CHANGES (the three pledge templates, the with-amount and
 * without-amount variants) it is re-uploaded, including when the fan pages back
 * to one they saw earlier. A set of "ever uploaded" keys got that last case
 * wrong: paging cause -> figure -> cause left the link unfurling to the figure
 * while the fan looked at the cause card.
 */
export function useBackerCardUpload({
  param,
  dataUrl,
  podcastSlug,
  shareIdentity,
  /** Which template is being shown, so a toggle re-uploads the right one. */
  variantKey,
}: {
  param: string | null;
  /** The rendered card as a `data:` URL, or absent while it is still drawing. */
  dataUrl: string | null | undefined;
  podcastSlug: string | null | undefined;
  shareIdentity: string | null | undefined;
  variantKey: string;
}): void {
  const lastVariant = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!param || !dataUrl || !podcastSlug || !shareIdentity) return;
    /*
     * A `blob:` src is the deck's FAST PATH — an object already in storage,
     * fetched back for the download link. Re-uploading it would be a round trip
     * to replace a file with itself. Only a freshly drawn canvas (`data:`) is
     * worth sending.
     */
    if (!dataUrl.startsWith("data:")) return;

    if (lastVariant.current.get(param) === variantKey) return;
    lastVariant.current.set(param, variantKey);

    let cancelled = false;
    void (async () => {
      try {
        const blob = await (await fetch(dataUrl)).blob();
        if (cancelled) return;
        const form = new FormData();
        form.append("file", blob, `${param}.jpg`);
        form.append("templateType", "guest");
        form.append("templateParam", param);
        form.append("podcastSlug", podcastSlug);
        form.append("xHandle", shareIdentity.replace(/^@/, "").toLowerCase());
        await fetch("/api/v2/share-image/upload", { method: "POST", body: form });
      } catch {
        /*
         * Swallowed on purpose, and this is the one place in the flow where that
         * is right: the fan is not waiting on it and there is nothing for them to
         * do about it. The consequence is a generic unfurl, which is what every
         * link did before this existed. A retry on the next render would be
         * worse — the variant is recorded before the request, so a broken
         * connection cannot turn into an upload loop.
         */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [param, dataUrl, podcastSlug, shareIdentity, variantKey]);
}
