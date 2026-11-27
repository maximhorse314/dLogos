// components/admin/hub/sections/SeoImagesPanel.tsx
//
// The Share Cards section's SEO preview: the page's og-eligible images from the
// share-image registry (`role: "og"`, through `storedImageChoices`), in one theme
// at a time, plus the nomination's custom slots, and the default picker over them.
//
// Every image is drawn on the server, and only on an explicit Generate / Regenerate.
// Opening the panel draws NOTHING: each image's address is deterministic (built from
// the page's slugs) and checked once (one HEAD): a stored image shows, a missing one
// shows its "not made yet" state with Generate.
// Generate / Regenerate takes `firedAt`, asks for the draw
// (`regenerateShareImageAction`, fire and forget, overwriting the one address) and
// polls on the shared schedule (`waitForShareImage(url, { since: firedAt })`), so the
// tile updates once storage holds a file written since the request.
"use client";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ImageOff, ImagePlus } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { hubRejectMessage } from "../logic";
import { storedImageChoices } from "../storedCards";
import { probeShareImage, waitForShareImage } from "@/lib/share-templates/probe";
import {
  parseSeoDefault,
  SHARE_PAGES,
  SHARE_THEMES,
  shareImageToken,
  type ShareImageKey,
  type SharePage,
  type ShareTheme,
} from "@/lib/share-templates/registry";
import type { HubDataSource, HubEntity, HubStoredImage, HubUploadSlot } from "../types";

/** checking: the one HEAD; drawing: after Generate / Regenerate; absent: not in storage, nothing asked. */
type TileStatus = "checking" | "drawing" | "ready" | "absent" | "failed";
interface Tile {
  status: TileStatus;
  /** The image's public URL; null when the server had nothing to draw. */
  url: string | null;
  /** What the tile shows once ready. */
  shownUrl: string | null;
}

/**
 * A redrawn image's display URL. The address is the same after a redraw and the browser
 * already holds the old bytes for it (shown a moment ago, cached up to five minutes), so the
 * tile names the fire time: the `since` wait proves the new file is stored, this makes the
 * browser fetch it.
 */
const redrawnUrl = (url: string, firedAt: number) => `${url}${url.includes("?") ? "&" : "?"}v=${firedAt.toString(36)}`;

/** Ask for a redraw, noting when it was asked: the wait takes only a file written since. */
async function fireRedraw(source: HubDataSource, entity: HubEntity, image: ShareImageKey, theme: ShareTheme): Promise<{ url: string; firedAt: number }> {
  const firedAt = Date.now();
  return { url: await source.regenerateShareImage(entity, image, theme), firedAt };
}

/** The token the page's og:image defaults to: the admin's pick when the registry accepts it, else the page default. */
export function seoDefaultToken(page: SharePage, saved: string | null | undefined): string {
  const parsed = parseSeoDefault(page, saved);
  if (parsed?.kind === "custom") return `c${parsed.slot}`;
  if (parsed?.kind === "image") return parsed.token;
  return shareImageToken({ image: SHARE_PAGES[page].defaultImage, theme: "light" }) ?? "";
}

interface Props {
  /** The page's nine custom slots (shown only where the page has them: nomination). */
  uploads: HubUploadSlot[];
  /** `share_overrides.seoDefaultVariant` as the section holds it (persisted, plus a just-saved pick). */
  seoDefault: string | null | undefined;
  onSetDefault: (token: string) => void;
  onPreview: (preview: { url: string; label: string }) => void;
}

export function SeoImagesPanel({ uploads, seoDefault, onSetDefault, onPreview }: Props) {
  const { source, entity } = useHubData();
  const page = entity.kind;
  const [theme, setTheme] = useState<ShareTheme>("light");
  const [reload, setReload] = useState(0);
  // One read of the page's images: the entity, the theme and a retry. Tiles and the
  // read's error are kept per read, so a new read starts clean without a reset.
  const read = `${entity.key}|${theme}|${reload}`;
  const [tiles, setTiles] = useState<Record<string, Tile>>({});
  const [loadError, setLoadError] = useState<{ read: string; message: string } | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  // The polls of the current read; aborted when the read changes or the panel unmounts.
  const polls = useRef<AbortController | null>(null);

  const choices = storedImageChoices(entity, theme);
  const error = loadError?.read === read ? loadError.message : null;
  const tileOf = (token: string): Tile | undefined => tiles[`${read}|${token}`];
  const defaultToken = seoDefaultToken(page, seoDefault);
  const customSlots = SHARE_PAGES[page].customSlots > 0 ? uploads.filter((u) => u.imageUrl) : [];

  const setTile = (key: string, tile: Tile) => setTiles((t) => ({ ...t, [key]: tile }));

  /** Look one stored image up: one HEAD, no draw. Missing is the "not made yet" state. */
  async function check(key: string, url: string | null, signal: AbortSignal): Promise<void> {
    if (!url) return setTile(key, { status: "failed", url: null, shownUrl: null });
    setTile(key, { status: "checking", url, shownUrl: null });
    const found = await probeShareImage(url);
    if (signal.aborted) return;
    setTile(key, found === "exists" ? { status: "ready", url, shownUrl: url } : { status: found === "missing" ? "absent" : "failed", url, shownUrl: null });
  }

  useEffect(() => {
    const ctrl = new AbortController();
    polls.current = ctrl;
    source.storedShareImages(entity, theme).then(
      (images: HubStoredImage[]) => {
        for (const img of images) void check(`${read}|${img.token}`, img.url, ctrl.signal);
      },
      (err: unknown) => {
        if (!ctrl.signal.aborted) setLoadError({ read, message: hubRejectMessage(err, HUB_COPY.share.seoUnavailable) });
      },
    );
    return () => ctrl.abort();
  }, [source, entity, theme, read]);

  /**
   * Generate / Regenerate one image: take the fire time, ask for the draw, then wait for a file
   * written since then (the address is the same, so the old file never counts). Resolves whether
   * the server accepted it; the tile updates on its own.
   */
  async function regenerate(c: (typeof choices)[number], quiet = false): Promise<boolean> {
    const signal = polls.current?.signal;
    if (!signal) return false;
    const key = `${read}|${c.token}`;
    const before = tileOf(c.token);
    setTile(key, { status: "drawing", url: before?.url ?? null, shownUrl: null });
    let url: string;
    let firedAt: number;
    try {
      ({ url, firedAt } = await fireRedraw(source, entity, c.image, c.theme));
    } catch (err) {
      setTile(key, before ?? { status: "failed", url: null, shownUrl: null });
      if (!quiet) toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
      return false;
    }
    void waitForShareImage(url, { signal, since: firedAt }).then((ok) => {
      if (signal.aborted) return;
      setTile(key, ok ? { status: "ready", url, shownUrl: redrawnUrl(url, firedAt) } : { status: "failed", url, shownUrl: null });
      if (quiet) return;
      if (ok) toast.success(HUB_COPY.share.seoRegenerated);
      else toast.error(HUB_COPY.share.seoGenerationTimedOut);
    });
    return true;
  }

  async function regenerateAll() {
    setBusyAll(true);
    let accepted = 0;
    try {
      for (const c of choices) if (await regenerate(c, true)) accepted += 1;
    } finally {
      setBusyAll(false);
    }
    if (accepted) toast.success(HUB_COPY.share.seoAllRequested(accepted));
    else toast.error(HUB_COPY.actionFailed);
  }

  return (
    <section className={h.section} aria-labelledby="hub-seo-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-seo-title" className={e.sectionTitle}>{HUB_COPY.share.seoPreviewTitle}</h3>
        <div className={h.seoHeadControls}>
          <div className={e.sortSeg} role="radiogroup" aria-label={HUB_COPY.share.themeLabel}>
            {SHARE_THEMES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={theme === t}
                className={`${e.sortSegBtn} ${theme === t ? e.sortSegOn : ""}`}
                onClick={() => setTheme(t)}
              >
                {HUB_COPY.share.themes[t]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`${e.btnPrimary} ${h.btnSm}`}
            disabled={busyAll || !!error}
            onClick={() => void regenerateAll()}
          >
            {busyAll ? HUB_COPY.share.regeneratingAll : HUB_COPY.share.regenerateAll}
          </button>
        </div>
      </div>
      <p className={h.sectionHint}>{HUB_COPY.share.seoPreviewHint}</p>
      {error && (
        <div className={`${h.notice} ${h.noticeWarn}`} role="alert" data-testid="hub-seo-error">
          <span>{error}</span>{" "}
          <button type="button" className={h.linkBtn} onClick={() => setReload((n) => n + 1)}>{HUB_COPY.share.tryAgain}</button>
        </div>
      )}
      <div className={h.gallery}>
        {choices.map((c) => {
          const tile = tileOf(c.token);
          const status: TileStatus = error ? "failed" : (tile?.status ?? "checking");
          const busy = status === "checking" || status === "drawing";
          const isDefault = c.token === defaultToken;
          return (
            <div key={c.token} className={h.tile} data-testid="hub-seo-tile" data-code={c.token} data-status={status}>
              {status === "ready" && tile?.shownUrl ? (
                <div className={h.tileArt}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a stored share image straight from storage, shown as crawlers get it */}
                  <img src={tile.shownUrl} alt={c.label} />
                </div>
              ) : status === "absent" ? (
                <div className={`${h.tileArt} ${h.tileFailed}`} data-testid="hub-seo-absent">
                  <ImagePlus size={18} aria-hidden />
                  <span>{HUB_COPY.share.seoNotMade}</span>
                </div>
              ) : status === "failed" ? (
                <div className={`${h.tileArt} ${h.tileFailed}`}>
                  <ImageOff size={18} aria-hidden />
                  <span>{tile?.url ? HUB_COPY.share.seoTimedOut : error ? HUB_COPY.share.seoUnavailable : HUB_COPY.share.seoNoImage}</span>
                </div>
              ) : (
                <div className={`${h.tileArt} ${h.tileSkeleton}`} aria-busy="true">
                  <span className={h.srOnly}>{status === "drawing" ? HUB_COPY.share.seoDrawing : HUB_COPY.share.seoChecking}</span>
                </div>
              )}
              <div className={h.tileHead}>
                <span className={h.tileName}>{c.label}</span>
                {isDefault && (
                  <span className={`${h.chip} ${h.chipAccent}`}>
                    <Check size={11} aria-hidden /> {HUB_COPY.share.defaultBadge}
                  </span>
                )}
              </div>
              <div className={h.tileActions}>
                <button
                  type="button"
                  className={h.linkBtn}
                  disabled={busy || busyAll || !!error}
                  onClick={() => void regenerate(c)}
                >
                  {status === "absent" ? HUB_COPY.share.generate : status === "failed" ? HUB_COPY.share.tryAgain : HUB_COPY.share.regenerate}
                </button>
                {status === "ready" && tile?.shownUrl && (
                  <button type="button" className={h.linkBtn} onClick={() => onPreview({ url: tile.shownUrl!, label: c.label })}>
                    {HUB_COPY.share.preview}
                  </button>
                )}
                {!isDefault && status === "ready" && (
                  <button type="button" className={h.linkBtn} onClick={() => onSetDefault(c.token)}>
                    {HUB_COPY.share.setDefault}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {customSlots.map((u) => {
          const token = `c${u.slot}`;
          const isDefault = token === defaultToken;
          return (
            <div key={token} className={h.tile} data-testid="hub-seo-upload-tile" data-code={token}>
              <div className={h.tileArt}>
                {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded custom image straight from storage */}
                <img src={u.imageUrl!} alt={HUB_COPY.share.customSlot(u.slot)} />
              </div>
              <div className={h.tileHead}>
                <span className={h.tileName}>{HUB_COPY.share.customSlot(u.slot)}</span>
                {isDefault && (
                  <span className={`${h.chip} ${h.chipAccent}`}>
                    <Check size={11} aria-hidden /> {HUB_COPY.share.defaultBadge}
                  </span>
                )}
              </div>
              <div className={h.tileActions}>
                <button type="button" className={h.linkBtn} onClick={() => onPreview({ url: u.imageUrl!, label: HUB_COPY.share.customSlot(u.slot) })}>
                  {HUB_COPY.share.preview}
                </button>
                {!isDefault && (
                  <button type="button" className={h.linkBtn} onClick={() => onSetDefault(token)}>
                    {HUB_COPY.share.setDefault}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
