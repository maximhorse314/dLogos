import React, { useEffect, useRef, useState } from "react";
import { exportToBlob, renderCandidate } from "@/lib/share-templates/render";
import type { CandidateData, CandidateTheme } from "@/lib/share-templates/shared/types";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { HUB_COPY } from "./copy";
import s from "./candidateCanvas.module.css";

interface Props {
  item: CandidateData;
  theme: CandidateTheme;
  backgroundUrl?: string | null;
  /** The filename stem for the download. */
  fileStem: string;
  /**
   * The site-wide CTA config to draw with. Omitted, the saved config is read
   * (what production draws); the share-cards editor passes its unsaved draft.
   */
  ctaConfig?: ShareCardCtaConfig | null;
  /**
   * The finished frame as a JPEG blob (the product's card format), once per
   * successful render; `null` on a failed one. The hub's composer handoff and
   * Preview read this — the canvas itself stays private to the frame.
   */
  onReady?: (blob: Blob | null) => void;
}

type Status = { state: "rendering" } | { state: "ready" } | { state: "error"; message: string };

/**
 * The frame a family shows when `availability()` withholds it for this data:
 * greyed, the reason stated, no canvas and no download. The hub falls back to
 * the entity's default card; the preview shows WHY rather than a hollow card.
 */
export function UnavailableFrame({ kind, theme, reason }: { kind: CandidateData["kind"]; theme: CandidateTheme; reason: string }) {
  return (
    <div className={`${s.frame} ${s.frameUnavailable}`} data-candidate={kind} data-theme={theme} data-state="unavailable" data-reason={reason}>
      <div className={s.unavailableBody} role="img" aria-label={`${kind} ${theme}: not offered. ${reason}`}>
        <span className={s.unavailableLabel}>Not offered for this data</span>
        <span className={s.unavailableReason}>{reason}</span>
      </div>
      <div className={s.frameFoot}>
        <span className={s.status} data-state="unavailable">
          {theme} · falls back to the default card
        </span>
      </div>
    </div>
  );
}

/**
 * One 1200x630 render, drawn at full size and scaled to fit by CSS, with a
 * download button under it. Re-renders whenever the data, theme or override
 * changes; a render that is superseded mid-flight is dropped rather than
 * painted over a newer one.
 */
export function CandidateCanvas({ item, theme, backgroundUrl, fileStem, onReady, ctaConfig }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const seq = useRef(0);
  const [status, setStatus] = useState<Status>({ state: "rendering" });
  // Like AutoCard before it: `onReady` is an inline arrow the parent passes
  // fresh every render — kept in a ref so a parent re-render can never
  // re-trigger the render effect. `item`/`theme`/`backgroundUrl` identity is
  // what should drive one.
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  // By VALUE: the editor hands a fresh draft object per keystroke, and only a
  // change this card would actually draw should re-render it.
  const ctaKey = ctaConfig === undefined ? "saved" : JSON.stringify(ctaConfig);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const mine = ++seq.current;
    setStatus({ state: "rendering" });
    // Draw onto an offscreen canvas first so a slow image load never leaves the
    // visible one half-painted; copy across when done.
    const off = document.createElement("canvas");
    const cta = ctaKey === "saved" ? null : { ctaConfig: JSON.parse(ctaKey) as ShareCardCtaConfig | null };
    renderCandidate(off, item, theme, { backgroundUrl, ...cta })
      .then(async () => {
        if (mine !== seq.current) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
        canvas.setAttribute("data-rendered", "true");
        setStatus({ state: "ready" });
        if (onReadyRef.current) {
          // Best-effort: a blob failure leaves the frame usable (Download PNG
          // reads the canvas directly) and tells the caller there is nothing
          // to hand on.
          const blob = await exportToBlob(off).catch(() => null);
          if (mine === seq.current) onReadyRef.current?.(blob);
        }
      })
      .catch((err: unknown) => {
        if (mine !== seq.current) return;
        setStatus({ state: "error", message: err instanceof Error ? err.message : "Render failed" });
        onReadyRef.current?.(null);
      });
  }, [item, theme, backgroundUrl, ctaKey]);

  // JPEG at the product's own quality, deliberately: the stored cards
  // (`exportToBlob` everywhere, JPEG 0.92) and the composer handoff above are
  // JPEG, so a downloaded card is byte-comparable with what the app uploads.
  const download = () => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileStem}-${theme}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      "image/jpeg",
      0.92
    );
  };

  return (
    <div className={s.frame} data-candidate={item.kind} data-theme={theme} data-state={status.state}>
      <canvas ref={ref} width={1200} height={630} aria-label={`${item.kind} ${theme}`} />
      <div className={s.frameFoot}>
        <span className={s.status} data-state={status.state}>
          {status.state === "rendering" ? "Rendering…" : status.state === "error" ? `Could not render: ${status.message}` : `${theme} · 1200×630`}
        </span>
        <button type="button" className={s.download} onClick={download} disabled={status.state !== "ready"}>
          {HUB_COPY.share.download}
        </button>
      </div>
    </div>
  );
}
