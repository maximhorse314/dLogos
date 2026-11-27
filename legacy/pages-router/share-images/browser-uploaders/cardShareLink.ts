import { useEffect, useState } from "react";
import { withCardParam } from "@/lib/nominate/backerShare";

/**
 * The card a fan picked, on the recipient's screen. Shared by the rally step
 * (both routers) and Spin, which draw a deck of cards locally and let the fan
 * page through it. The Pages path `prototypes/nominate/components/useCardShareLink`
 * re-exports this module.
 *
 * The nomination page serves `share/guest/{show}/{guest}/{param}.jpg` as its
 * og:image when a link carries `?t={param}` and the param is an 8-char hex hash
 * (`isShareParamHash`, `lib/seo/imageForUserAgent.ts`). So the picked card is
 * uploaded there through `/api/v2/share-image/upload` and the link names it.
 *
 * ONLY AFTER THE UPLOAD LANDS. The page does not check that the object exists,
 * and X caches a link's preview for days, so a link posted before the image is
 * there would stay broken. Until the upload succeeds the link carries no `?t=`
 * and unfurls with the nomination's ordinary default card.
 */

/** 8 hex chars from a card's content key: the same card always gets the same param. */
export function cardParam(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Params already in storage, this tab. Reopening a deck does not upload the same card twice. */
const uploaded = new Set<string>();
const inFlight = new Map<string, Promise<boolean>>();

function upload(param: string, dataUrl: string, podcastSlug: string, nomineeSlug: string): Promise<boolean> {
  const id = `${podcastSlug}/${nomineeSlug}/${param}`;
  if (uploaded.has(id)) return Promise.resolve(true);
  const running = inFlight.get(id);
  if (running) return running;
  const job = (async () => {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const form = new FormData();
      form.append("file", blob, `${param}.jpg`);
      form.append("templateType", "guest");
      form.append("templateParam", param);
      form.append("podcastSlug", podcastSlug);
      form.append("xHandle", nomineeSlug);
      const res = await fetch("/api/v2/share-image/upload", { method: "POST", body: form });
      if (!res.ok) return false;
      uploaded.add(id);
      return true;
    } catch {
      // The link simply stays on the default card; nothing the fan has to do.
      return false;
    } finally {
      inFlight.delete(id);
    }
  })();
  inFlight.set(id, job);
  return job;
}

/**
 * The link to share: `baseUrl` carrying the picked card once it is in storage, else `baseUrl` unchanged.
 * `cardKey` names the card's content (null: nothing to upload). Only a freshly drawn `data:` card is
 * uploaded; `live` is false for a pairing with no nomination page to upload against.
 */
export function useCardShareLink({
  cardKey,
  dataUrl,
  podcastSlug,
  nomineeSlug,
  baseUrl,
  live,
}: {
  cardKey: string | null;
  dataUrl: string | null | undefined;
  podcastSlug: string | null | undefined;
  nomineeSlug: string | null | undefined;
  baseUrl: string;
  live: boolean;
}): string {
  const show = podcastSlug ?? "";
  const guest = (nomineeSlug ?? "").toLowerCase();
  const param = cardKey ? cardParam(cardKey) : null;
  const id = param ? `${show}/${guest}/${param}` : "";
  const [ready, setReady] = useState<Set<string>>(() => new Set(uploaded));

  useEffect(() => {
    if (!live || !param || !dataUrl || !show || !guest) return;
    if (!dataUrl.startsWith("data:")) return;
    let cancelled = false;
    void upload(param, dataUrl, show, guest).then((ok) => {
      if (ok && !cancelled) setReady((r) => new Set(r).add(id));
    });
    return () => {
      cancelled = true;
    };
  }, [dataUrl, id, live, guest, param, show]);

  return live && param && ready.has(id) ? withCardParam(baseUrl, param) : baseUrl;
}
