// components/admin/hub/sections/ShareCardsSection.tsx
"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, Star } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubSectionAvailable } from "../access";
import { useHubCards, useInvalidateHub } from "../useHubQueries";
import { useHubDraft } from "../HubDraftContext";
import { hubRejectMessage } from "../logic";
import { stripBlankOverrides } from "@/lib/share-templates/effectiveImages";
import { CTA_STYLES, isCtaStyle } from "@/schemas/admin-ops/shareOverrides";
import { applyOverridesToCandidate } from "@/lib/share-templates/shared/fromGenerateOpts";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import { CandidateCanvas, UnavailableFrame } from "../CandidateCanvas";
import { HubRead } from "../HubRead";
import type { HubCardGallery, HubSectionId, HubShareOverrides, HubUploadSlot } from "../types";
import { isShareImageKey, SHARE_PAGES } from "@/lib/share-templates/registry";
import type { CandidateKind } from "@/lib/share-templates/shared/types";
import { CtaRail, type CtaScope } from "@/components/admin/shareCards/CtaRail";
import { sliceFor, useCtaDraft } from "@/components/admin/shareCards/useCtaDraft";
import { useShareLink } from "@/hooks/useShareLink";
import { hubShareRef } from "../storedCards";
import { SeoImagesPanel } from "./SeoImagesPanel";

/**
 * The gallery previews in LIGHT, the theme every page's og:image is drawn in
 * (`services/shareCards`): the hub previews the same
 * artwork an admin would download and post.
 */
const CARD_THEME = "light" as const;

interface Props { onGoToSection: (s: HubSectionId) => void }

export function ShareCardsSection({ onGoToSection }: Props) {
  return (
    <HubRead read={useHubCards()} fallback={<p className={h.sectionHint}>{HUB_COPY.share.rendering}</p>}>
      {(data) => <ShareCardsBody onGoToSection={onGoToSection} data={data} />}
    </HubRead>
  );
}

function ShareCardsBody({ onGoToSection, data }: Props & { data: HubCardGallery }) {
  const { source, entity, viewer } = useHubData();
  // The site-wide CTA (every page's cards, per template) is admin-only: a podcast
  // manager edits only this page's override below.
  const canModifyCta = viewer !== "manager";
  const cta = useCtaDraft(canModifyCta);
  const [ctaScope, setCtaScope] = useState<CtaScope | null>(null);
  // A podcast manager has no Composer (it posts from dLogos's X account), so no way into it.
  const canCompose = useHubSectionAvailable("compose");
  const invalidate = useInvalidateHub();
  const draft = useHubDraft();

  // Per-render overrides (form) vs the persisted ones the read returned. `form` is
  // seeded from the persisted overrides exactly once (seededRef) so Apply can never
  // clobber a field the admin never touched -- see stripBlankOverrides + onApply.
  const [form, setForm] = useState<HubShareOverrides>({});
  const seededRef = useRef(false);
  const [applied, setApplied] = useState<HubShareOverrides>({});
  const [persist, setPersist] = useState(false);
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);
  const familyUrls = useRef<Record<string, string | null>>({});
  const familyBlobs = useRef<Record<string, Blob | null>>({});
  // Which tiles have a blob ready, for the gallery generation they were drawn for.
  const [ready, setReady] = useState<{ of: unknown; ids: Record<string, boolean> }>({ of: null, ids: {} });
  const fileInputs = useRef<Record<number, HTMLInputElement | null>>({});
  const [order, setOrder] = useState<number[] | null>(null);
  const [busySlot, setBusySlot] = useState<number | null>(null);

  useEffect(() => {
    if (!seededRef.current) {
      setForm({ ...data.overrides });
      seededRef.current = true;
    }
  }, [data]);

  const persisted = data.overrides ?? {};
  const effective = useMemo(() => ({ ...persisted, ...applied }), [persisted, applied]);
  // Every family gets the admin's effective overrides applied (images, CTA,
  // background) and is then asked whether it may be OFFERED for this data: a
  // family that would draw a hollow card renders greyed with the reason instead.
  // The page's share link, printed in every card's footer the way it ships.
  const shareLink = useShareLink(hubShareRef(entity));
  const gallery = useMemo(() => {
    return data.families.map((family) => {
      const { item, renderOptions } = applyOverridesToCandidate(family.item, effective, { siteLabel: shareLink?.label });
      return { ...family, item, renderOptions, availability: candidateAvailability(item) };
    });
  }, [data, effective, shareLink]);

  // The site-wide CTA rail edits a TEMPLATE, and on a nomination page five tone
  // tiles are one template: say so, so a change to "Casual" surprises no one.
  const ctaTemplates = useMemo<CandidateKind[]>(
    () => Array.from(new Set((gallery ?? []).map((f) => f.kind))),
    [gallery],
  );
  const ctaNote = useMemo(() => {
    if (!ctaScope || ctaScope === "defaults") return "Applies on every page, not only this one.";
    const sharing = (gallery ?? []).filter((f) => f.kind === ctaScope).map((f) => f.label);
    return sharing.length > 1
      ? `Applies on every page, to ${sharing.length} cards here: ${sharing.join(", ")}.`
      : "Applies on every page, not only this one.";
  }, [ctaScope, gallery]);

  async function setSeoDefault(code: string) {
    try {
      await source.saveShareOverrides(entity, { ...stripBlankOverrides(persisted), seoDefaultVariant: code }, true);
      setApplied((a) => ({ ...a, seoDefaultVariant: code }));
      await invalidate();
      toast.success(HUB_COPY.share.defaultSaved);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    }
  }

  const carouselOrder = useMemo(() => {
    if (order) return order;
    return (data.uploads ?? [])
      .filter((u) => u.imageUrl && u.carouselPosition !== null)
      .sort((a, b) => (a.carouselPosition ?? 0) - (b.carouselPosition ?? 0))
      .map((u) => u.slot);
  }, [data.uploads, order]);

  async function onApply() {
    try {
      await source.saveShareOverrides(entity, stripBlankOverrides(form), persist);
      // Only assert the override once the save actually went through -- a failed
      // save must not leave the preview showing something that was never stored.
      setApplied(form);
      if (persist) { await invalidate(); toast.success(HUB_COPY.share.persisted); }
      else toast(HUB_COPY.share.applied);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    }
  }

  async function onUpload(slot: number, file: File) {
    setBusySlot(slot);
    try {
      await source.saveUpload(entity, slot, file);
      await invalidate();
      toast.success(HUB_COPY.share.uploaded);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusySlot(null); }
  }

  async function onRemove(slot: number) {
    setBusySlot(slot);
    try {
      await source.removeUpload(entity, slot);
      setOrder((o) => (o ? o.filter((s) => s !== slot) : o));
      await invalidate();
      toast.success(HUB_COPY.share.removed);
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally { setBusySlot(null); }
  }

  function toggleCarousel(slot: number) {
    setOrder((prev) => {
      const cur = prev ?? carouselOrder;
      return cur.includes(slot) ? cur.filter((s) => s !== slot) : [...cur, slot];
    });
  }
  function move(slot: number, dir: -1 | 1) {
    setOrder((prev) => {
      const cur = [...(prev ?? carouselOrder)];
      const i = cur.indexOf(slot);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      [cur[i], cur[j]] = [cur[j], cur[i]];
      return cur;
    });
  }
  async function saveOrder() {
    try {
      await source.saveCarousel(entity, carouselOrder);
      await invalidate();
      // Cleared after the invalidated read lands, so the list never flashes the
      // stale (pre-save) order in the gap between the two.
      setOrder(null);
      toast.success(HUB_COPY.share.orderSaved);
    } catch (err) {
      // The carousel route's message is the ONE thing that says whether the saved
      // order still stands or the carousel may have been cleared. Swallowing it
      // threw away the sentence that route exists to produce.
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(HUB_COPY.share.copied);
    } catch {
      // DELIBERATELY generic: this rejects with a DOMException whose message is
      // browser text, not copy anybody wrote for an admin to read.
      toast.error(HUB_COPY.actionFailed);
    }
  }

  function onFamilyReady(id: string, blob: Blob | null) {
    const prev = familyUrls.current[id];
    if (prev) URL.revokeObjectURL(prev);
    familyBlobs.current[id] = blob;
    familyUrls.current[id] = blob ? URL.createObjectURL(blob) : null;
    setReady((r) => ({ of: gallery, ids: { ...(r.of === gallery ? r.ids : {}), [id]: !!blob } }));
  }

  // A new gallery generation (fresh read, or overrides applied) invalidates
  // every rendered blob: Preview / Use in Composer must never hand over the
  // PREVIOUS render's card while the new one is still drawing, so the ready
  // map is read only for the generation it was written for, and the blob/url
  // stores reset with it. The cleanup revokes the outgoing generation's object
  // URLs (per-id replacement within a generation is handled in onFamilyReady
  // above), and doubles as the unmount cleanup.
  useEffect(() => {
    familyBlobs.current = {};
    familyUrls.current = {};
    return () => {
      for (const url of Object.values(familyUrls.current)) if (url) URL.revokeObjectURL(url);
    };
  }, [gallery]);

  /**
   * The composer previews this tile's canvas blob, and the post asks the server to
   * draw the same registry entry (`composeShareCardAction`): the browser never
   * uploads a card. The server draws from the page's SAVED settings, so an
   * applied-but-unsaved override shows in the preview only.
   */
  function attachFamilyCardToComposer(id: string, label: string) {
    const blob = familyBlobs.current[id];
    const image = `${entity.kind}.${id}`;
    if (!blob || !isShareImageKey(image)) return;
    // A NEW object URL, not the one this section tracks and revokes on unmount --
    // the modal unmounts this whole section when the admin jumps to the composer.
    const composerUrl = URL.createObjectURL(blob);
    draft.attachCard(composerUrl, label, { image, theme: CARD_THEME });
    onGoToSection("compose");
  }

  // Custom images are the nomination page's alone (its og:image chain reads them).
  const hasCustomSlots = SHARE_PAGES[entity.kind].customSlots > 0;

  // A failed read is stated; "Rendering" stays what it says it is, the canvas step.
  if (!gallery) return <p className={h.sectionHint}>{HUB_COPY.share.rendering}</p>;

  return (
    <>
      <SeoImagesPanel
        uploads={data.uploads}
        seoDefault={effective.seoDefaultVariant}
        onSetDefault={(token) => void setSeoDefault(token)}
        onPreview={setPreview}
      />

      {/* Auto cards */}
      <section className={h.section} aria-labelledby="hub-auto-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-auto-title" className={e.sectionTitle}>{HUB_COPY.share.autoTitle}</h3>
        </div>
        <p className={h.sectionHint}>{HUB_COPY.share.autoHint}</p>
        <div className={h.autoLayout} data-rail={ctaScope ? "open" : undefined}>
        <div className={h.gallery}>
          {gallery.map((family) => {
            const cardReady = ready.of === gallery && !!ready.ids[family.id];
            return (
              <div
                key={family.id}
                className={h.tile}
                data-testid="hub-family-tile"
                data-family={family.id}
                data-available={family.availability.available}
                data-cta-editing={ctaScope === family.kind || undefined}
              >
                {family.availability.available ? (
                  <>
                    <CandidateCanvas
                      item={family.item}
                      theme={CARD_THEME}
                      backgroundUrl={family.renderOptions.backgroundUrl}
                      fileStem={`${entity.kind}-${family.id}`}
                      onReady={(blob) => onFamilyReady(family.id, blob)}
                      ctaConfig={cta.preview ? sliceFor(family.kind, cta.preview) : undefined}
                    />
                    <div className={h.tileHead}><span className={h.tileName}>{family.label}</span></div>
                    <div className={h.tileActions}>
                      <button type="button" className={h.linkBtn} disabled={!cardReady} onClick={() => { const u = familyUrls.current[family.id]; if (u) setPreview({ url: u, label: family.label }); }}>{HUB_COPY.share.preview}</button>
                      {canModifyCta && (
                        <button type="button" className={h.linkBtn} aria-label={`${HUB_COPY.share.modify} the CTA for ${family.label}`} onClick={() => setCtaScope(family.kind)}>
                          {HUB_COPY.share.modify}
                        </button>
                      )}
                      {canCompose && family.composable !== false && <button type="button" className={h.linkBtn} disabled={!cardReady} onClick={() => attachFamilyCardToComposer(family.id, family.label)}>{HUB_COPY.share.useInComposer}</button>}
                    </div>
                    {canCompose && family.composable === false && (
                      <p className={h.tileNote} data-testid="hub-family-not-postable">{HUB_COPY.share.notPostable}</p>
                    )}
                  </>
                ) : (
                  <>
                    <UnavailableFrame kind={family.kind} theme={CARD_THEME} reason={family.availability.reason ?? ""} />
                    <div className={h.tileHead}><span className={h.tileName}>{family.label}</span></div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        {canModifyCta && (
          <CtaRail
            variant="docked"
            open={ctaScope !== null}
            onOpenChange={(open) => { if (!open) setCtaScope(null); }}
            scope={ctaScope ?? "defaults"}
            onScopeChange={setCtaScope}
            templates={ctaTemplates}
            note={ctaNote}
            draft={cta.draft}
            onDraftChange={cta.setDraft}
            status={cta.status}
            dirty={cta.dirty}
            saving={cta.saving}
            canSave={cta.canSave}
            onSave={cta.save}
            onDiscard={cta.discard}
          />
        )}
        </div>

        <div className={h.notice}>
          <strong>{HUB_COPY.share.overridesTitle}</strong>
          <div className={h.fieldGrid} style={{ marginTop: 10 }}>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.speakerImage}</span>
              <input className={h.field} type="url" value={form.speakerImageUrl ?? ""} onChange={(ev) => setForm({ ...form, speakerImageUrl: ev.target.value })} placeholder="https://" aria-label={HUB_COPY.share.speakerImage} />
            </label>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.podcastImage}</span>
              <input className={h.field} type="url" value={form.podcastImageUrl ?? ""} onChange={(ev) => setForm({ ...form, podcastImageUrl: ev.target.value })} placeholder="https://" aria-label={HUB_COPY.share.podcastImage} />
            </label>
          </div>
          {/* The call to action. `resolveEffectiveShareImages` carries these two
              keys onto the resolved opts (`ResolvedShareCta`) and
              `applyOverridesToCandidate` puts them on every family above, so the
              previews move the moment Apply lands — and the stored pair reaches
              production's own cards through the same resolver. */}
          <div className={h.fieldGrid} style={{ marginTop: 10 }}>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.ctaStyleLabel}</span>
              <select
                className={h.field}
                value={form.ctaStyle ?? ""}
                // Narrowed rather than cast: a `<select>` can only emit an option
                // we rendered, so anything else is a bug, and clearing beats
                // storing a style the renderer cannot draw.
                onChange={(ev) => setForm({ ...form, ctaStyle: isCtaStyle(ev.target.value) ? ev.target.value : "" })}
                aria-label={HUB_COPY.share.ctaStyleLabel}
              >
                {/* Blank is "no override", which stripBlankOverrides removes. It is
                    NOT the same as `none`, which is a real instruction to draw no
                    button — collapsing the two would make the default unreachable. */}
                <option value="">{HUB_COPY.share.ctaStyleDefault}</option>
                {CTA_STYLES.map((style) => (
                  <option key={style} value={style}>{HUB_COPY.share.ctaStyles[style]}</option>
                ))}
              </select>
            </label>
            <label className={h.fieldGroup}>
              <span className={h.fieldLabel}>{HUB_COPY.share.ctaTextLabel}</span>
              <input
                className={h.field}
                type="text"
                maxLength={40}
                value={form.ctaLabel ?? ""}
                onChange={(ev) => setForm({ ...form, ctaLabel: ev.target.value })}
                aria-label={HUB_COPY.share.ctaTextLabel}
              />
            </label>
          </div>
          <div className={h.actions} style={{ marginTop: 8 }}>
            <span className={h.fieldLabel}>{HUB_COPY.share.ctaHint}</span>
            <span style={{ flex: 1 }} />
            {HUB_COPY.share.ctaPresets.map((preset) => (
              <button key={preset} type="button" className={h.presetChip} onClick={() => setForm({ ...form, ctaLabel: preset })}>
                {preset}
              </button>
            ))}
          </div>
          <div className={h.actions} style={{ marginTop: 10 }}>
            <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={onApply}>{HUB_COPY.share.apply}</button>
            <label className={h.checkbox}>
              <input type="checkbox" checked={persist} onChange={(ev) => setPersist(ev.target.checked)} /> {HUB_COPY.share.persistLabel}
            </label>
          </div>
        </div>
      </section>

      {/* Custom Thumbnails: the nomination page's nine slots, uploaded through the hub's
          multipart route (app/api/v2/admin/hub/uploads/[slot]). */}
      {hasCustomSlots && (
        <section className={h.section} aria-labelledby="hub-uploads-title">
          <div className={e.sectionHeadRow}>
            <h3 id="hub-uploads-title" className={e.sectionTitle}>{HUB_COPY.share.uploadsTitle}</h3>
            {order && <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={saveOrder}>{HUB_COPY.share.saveOrder}</button>}
          </div>
          <p className={h.sectionHint}>{HUB_COPY.share.uploadsHint}</p>
          <div className={h.gallery}>
            {data.uploads.map((u: HubUploadSlot) => {
              const inCarousel = carouselOrder.includes(u.slot);
              const pos = carouselOrder.indexOf(u.slot);
              return (
                <div key={u.slot} className={h.tile} data-testid="hub-upload-slot">
                  <div className={h.tileArt}>
                    {u.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- stored share image
                      <img src={u.imageUrl} alt={HUB_COPY.share.customSlot(u.slot)} />
                    ) : (
                      <span>{HUB_COPY.share.empty}</span>
                    )}
                  </div>
                  <div className={h.tileHead}>
                    <span className={h.tileName}>{HUB_COPY.share.customSlot(u.slot)}</span>
                    {/* Inside the image guard: a cleared slot kept its position chip and
                        claimed a place in a carousel it no longer has anything to show in. */}
                    {u.imageUrl && inCarousel && <span className={`${h.chip} ${h.chipAccent}`}>#{pos + 1}{pos === 0 && <Star size={11} aria-hidden />}</span>}
                  </div>
                  <div className={h.tileActions}>
                    <input ref={(n) => { fileInputs.current[u.slot] = n; }} type="file" accept="image/*" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void onUpload(u.slot, f); ev.target.value = ""; }} />
                    <button type="button" className={h.linkBtn} disabled={busySlot === u.slot} onClick={() => fileInputs.current[u.slot]?.click()}>{u.imageUrl ? HUB_COPY.share.replace : HUB_COPY.share.upload}</button>
                    {u.imageUrl && (
                      <>
                        <button type="button" className={h.linkBtn} onClick={() => setPreview({ url: u.imageUrl!, label: HUB_COPY.share.customSlot(u.slot) })}>{HUB_COPY.share.preview}</button>
                        <button type="button" className={h.linkBtn} onClick={() => void copyLink(u.imageUrl!)}>{HUB_COPY.share.copyLink}</button>
                        {canCompose && <button type="button" className={h.linkBtn} onClick={() => { draft.attachCard(u.imageUrl!, HUB_COPY.share.customSlot(u.slot)); onGoToSection("compose"); }}>{HUB_COPY.share.useInComposer}</button>}
                        <button type="button" className={h.linkBtn} onClick={() => toggleCarousel(u.slot)}>{inCarousel ? HUB_COPY.share.inCarousel : HUB_COPY.share.addToCarousel}</button>
                        {inCarousel && (
                          <>
                            <button type="button" className={h.iconBtn} aria-label={HUB_COPY.share.moveUp} onClick={() => move(u.slot, -1)}><ArrowUp size={14} /></button>
                            <button type="button" className={h.iconBtn} aria-label={HUB_COPY.share.moveDown} onClick={() => move(u.slot, 1)}><ArrowDown size={14} /></button>
                          </>
                        )}
                        <button type="button" className={`${h.linkBtn} ${h.btnDanger}`} disabled={busySlot === u.slot} onClick={() => void onRemove(u.slot)}>{HUB_COPY.share.remove}</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* A nested Radix dialog rather than a hand-rolled overlay: the layer stack
          gives Escape to the TOPMOST dialog, so closing the card no longer closes
          the whole hub, and focus returns to the button that opened it. */}
      <Dialog.Root open={!!preview} onOpenChange={(o) => { if (!o) setPreview(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className={h.previewBackdrop} onClick={() => setPreview(null)} />
          <Dialog.Content className={h.previewContent} aria-describedby={undefined}>
            <Dialog.Title className={h.srOnly}>{preview?.label ?? ""}</Dialog.Title>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element -- large preview of a rendered card
              <img className={h.previewImg} src={preview.url} alt={preview.label} />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
