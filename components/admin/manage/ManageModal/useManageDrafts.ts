// components/admin/manage/ManageModal/useManageDrafts.ts
//
// Loads existing rows for each content section via manage.loadRows, holds
// editable drafts + originals, and exposes a save() that diffs each section
// with deriveOpsQueue and submits via useSectionSaves. Mirrors useSeedingFlow's
// drafts/originals model, but seeded from persisted rows (with id) on open.
//
// Task 7: also GETs the metadata endpoint on open (fresh) to seed
// pageConfigDraft with the live page_config — fixing the stale-on-open bug.
// Layout setters (setLayoutRows / setHidden / setActivitySpeed) write into
// pageConfigDraft while preserving existing title/subtitle overrides.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ManageSection, ModalContext, Surface } from "@/components/admin/manage/types";
import { NOMINATION_SECTIONS } from "@/components/admin/sections/registry/nomination";
import { nomineeRef } from "@/components/admin/sections/registry/nomination/_shared";
import { hubNominationMetadataAction } from "@/app/_shared/admin/hubActions";
import { SECTIONS_BY_SURFACE } from "@/components/admin/sections/registry";
import {
  MANAGE_CONTENT_SECTION_IDS,
  DEFAULT_ACTIVITY_FEED_SPEED,
} from "@/lib/nomination/sections";
import { toSeedClientContext } from "@/components/admin/seeding/seedClient";
import type { NominationPageConfig, NominationSectionId, NominationPageSection } from "@/lib/nomination/sections";
import { useSectionSaves } from "@/hooks/queries/useSectionSaves";
import type { SectionSaveInput } from "@/hooks/queries/useSectionSaves";
import { useAccessToken } from "@/hooks/useAccessToken";
import { deriveOpsQueue, emptyQueue, type OpsQueue, type RowWithIdentity } from "@/utils/admin/saveTargets/opsQueue";
import { findInvalidSections, isBlankRow } from "@/utils/admin/validateRows";
import { applySectionTitle, applySectionSubtitle } from "@/components/nomination/sectionTitleHelpers";
import { buildLayoutRows } from "./pageLayout";

type PerSection = { rows: unknown[]; loading: boolean; error: string | null };

// Registry ids for nomination content that is NOT in NOMINATION_SECTION_MANIFEST
// because it renders inline in the hero rather than as an independent, orderable
// page section — there is nothing to toggle in page_config for it, so it was
// never given a manifest entry. That also left it invisible to Manage, since
// MANAGE_CONTENT_SECTION_IDS is derived solely from the manifest.
const NOMINATION_HERO_EMBEDDED_SECTION_IDS = ["nomination_tags"];

// Derive the pending-ops queue for one section. Multi-item sections diff via
// deriveOpsQueue (id/_tempId identity). SINGLE-ITEM sections (e.g.
// why_this_matters) load a single row that carries NO id/_tempId, so the
// id-based diff classifies it as nothing → empty queue → silent noop. For those
// we instead emit the whole row as an update when it differs from the original;
// the section's buildWriteOps upserts it on its conflict key. This is the fix
// for "says saved but nothing persisted" on single-item sections.
function deriveSectionQueue(
  s: ManageSection,
  original: unknown[],
  draft: unknown[],
): OpsQueue<RowWithIdentity> {
  if (s.review?.singleItem) {
    const o = (original ?? [])[0];
    const d = (draft ?? [])[0];
    const changed = JSON.stringify(o ?? null) !== JSON.stringify(d ?? null);
    return changed && d != null
      ? { inserts: [], updates: [d as RowWithIdentity], deletes: [] }
      : emptyQueue<RowWithIdentity>();
  }
  const rowSchema = s.review?.rowSchema;
  return deriveOpsQueue(
    (original ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
    (draft ?? []) as { id?: string; _tempId?: string; _deleted?: boolean }[],
    {
      ...(s.save.orderField ? { orderField: s.save.orderField } : {}),
      // Drop blank/unstarted new rows so they neither block nor get written
      // (matches getRowErrors treating a blank row as not-an-error).
      ...(rowSchema ? { isBlankInsert: (row: RowWithIdentity) => isBlankRow(rowSchema, row) } : {}),
    },
  ) as OpsQueue<RowWithIdentity>;
}

export function useManageDrafts(context: ModalContext, surface: Surface = "nomination") {
  const { accessToken } = useAccessToken();

  // Stable: the section lists are module-level constants. Podcast/speaker use
  // their whole registry; nomination uses the manifest-ordered Tier-1 set, PLUS
  // any hero-embedded content sections that have no independent page_config
  // visibility toggle (and so were never added to the manifest) but still need
  // a Manage editor — nomination_tags (taxonomy) is the only one today.
  const sections: ManageSection[] = useMemo(
    () =>
      surface === "nomination"
        ? [...NOMINATION_HERO_EMBEDDED_SECTION_IDS, ...MANAGE_CONTENT_SECTION_IDS]
            .map((id) => NOMINATION_SECTIONS.find((s) => s.id === id))
            .filter((s): s is ManageSection => !!s && !s.disabled && typeof s.manage?.loadRows === "function")
        : SECTIONS_BY_SURFACE[surface].filter((s) => !s.disabled && typeof s.manage?.loadRows === "function"),
    [surface],
  );

  const [bySection, setBySection] = useState<Record<string, PerSection>>({});
  const [drafts, setDrafts] = useState<Record<string, unknown[]>>({});
  const [originals, setOriginals] = useState<Record<string, unknown[]>>({});
  const [postAsDlogos, setPostAsDlogos] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);

  // Page-config draft: loaded fresh from metadata on open (Task 7).
  // Starts as null; seeded after the metadata fetch completes.
  const [pageConfigDraft, setPageConfigDraft] = useState<NominationPageConfig>(
    (context.page_config as NominationPageConfig) ?? null,
  );
  const [pageConfigDirty, setPageConfigDirty] = useState(false);
  // True once the metadata fetch has resolved (even if page_config was null).
  const [pageConfigLoaded, setPageConfigLoaded] = useState(false);

  // Page-heading override (custom_title) draft — sibling column to page_config,
  // loaded from the same metadata fetch and saved through the same upsert.
  const [customTitle, setCustomTitleState] = useState<string | null>(
    (context.custom_title as string | null) ?? null,
  );
  const [customTitleDirty, setCustomTitleDirty] = useState(false);

  const saves = useSectionSaves(accessToken ?? "");
  // True right after a clean save (until the next edit) — drives the footer
  // "Saved" indicator while the Save button stays a (disabled) "Save changes".
  const [justSaved, setJustSaved] = useState(false);
  // True while the post-save baseline refresh is in flight — blocks a re-save in
  // that window (a new-insert section reads as dirty until its rows reload with
  // server ids, which could otherwise double-submit / duplicate-insert).
  const [reloading, setReloading] = useState(false);

  // Load (or reload) every content section's rows + the page_config/custom_title
  // baseline. Reused on open AND after a successful save, so newly-inserted rows
  // pick up their server ids and the dirty baseline resets. `silent` keeps the
  // current rows visible during a post-save refresh (no skeleton flash).
  const loadAll = useCallback(
    async (opts?: { silent?: boolean }): Promise<void> => {
      if (!accessToken) return;
      if (!opts?.silent) {
        setBySection(() => {
          const init: Record<string, PerSection> = {};
          for (const s of sections) init[s.id] = { rows: [], loading: true, error: null };
          return init;
        });
      }
      // ── Content-section rows ──
      const sectionLoads = sections.map(async (s) => {
        try {
          const rows = await s.manage!.loadRows(context, { accessToken });
          setOriginals((p) => ({ ...p, [s.id]: rows }));
          setDrafts((p) => ({ ...p, [s.id]: rows }));
          setBySection((p) => ({ ...p, [s.id]: { rows, loading: false, error: null } }));
        } catch (err) {
          setBySection((p) => ({
            ...p,
            [s.id]: { rows: [], loading: false, error: err instanceof Error ? err.message : "Failed to load" },
          }));
        }
      });
      // ── page_config + custom_title baseline (nomination only) ──
      // The podcast Manage modal has no page-layout/title card and no nomination
      // metadata row, so skip the fetch and mark the baseline loaded immediately.
      const metaLoad = (async () => {
        if (surface !== "nomination") {
          setPageConfigLoaded(true);
          return;
        }
        try {
          const res = await hubNominationMetadataAction(accessToken, nomineeRef(context));
          if (res.success && res.data) {
            setPageConfigDraft((res.data.page_config as NominationPageConfig | null) ?? null);
            setCustomTitleState(res.data.custom_title ?? null);
          }
        } catch {
          // Non-fatal: keep whatever was loaded before.
        } finally {
          setPageConfigLoaded(true);
        }
      })();
      await Promise.allSettled([...sectionLoads, metaLoad]);
    },
     
    [accessToken, sections, context],
  );

  // Initial load (once, when the token is ready).
  useEffect(() => {
    if (loaded || !accessToken) return;
    setLoaded(true);
    loadAll();
  }, [loaded, accessToken, loadAll]);

  // After a clean save: refresh the baseline in place (drafts/originals reload
  // with server ids → dirty resets → Save disables, re-enabling only on the next
  // edit) and reset the job state so a later save resubmits fresh. The modal stays
  // open so the admin can keep editing — no "Done"/reload here.
  useEffect(() => {
    if (!saves.succeeded) return;
    setPageConfigDirty(false);
    setCustomTitleDirty(false);
    setJustSaved(true);
    setReloading(true);
    void loadAll({ silent: true }).finally(() => setReloading(false));
    saves.reset();
     
  }, [saves.succeeded]);

  const setSectionDraft = useCallback((id: string, next: unknown[]) => {
    setDrafts((p) => ({ ...p, [id]: next }));
  }, []);

  const setCustomTitle = useCallback((v: string | null) => {
    setCustomTitleState(v && v.trim().length ? v : null);
    setCustomTitleDirty(true);
  }, []);

  // Clear ALL per-section title/subtitle overrides (revert headings to defaults).
  const clearSectionTitles = useCallback(() => {
    setPageConfigDraft((prev) => {
      if (!prev?.sections) return prev;
      return {
        ...prev,
        sections: prev.sections.map((sec) => {
          const next = { ...sec };
          delete next.title;
          delete next.subtitle;
          return next;
        }),
      };
    });
    setPageConfigDirty(true);
  }, []);

  const setSectionTitle = useCallback((pageConfigId: NominationSectionId, v: string | null) => {
    setPageConfigDraft((c) => applySectionTitle(c, pageConfigId, v));
    setPageConfigDirty(true);
  }, []);

  const setSectionSubtitle = useCallback((pageConfigId: NominationSectionId, v: string | null) => {
    setPageConfigDraft((c) => applySectionSubtitle(c, pageConfigId, v));
    setPageConfigDirty(true);
  }, []);

  // ── Layout setters ─────────────────────────────────────────────────────────
  // Each setter writes into pageConfigDraft while preserving title/subtitle
  // overrides that Task-6 heading edits may already have placed there.

  const setLayoutRows = useCallback((nextRows: NominationPageSection[]) => {
    setPageConfigDraft((prev) => {
      // Merge: the new rows carry visible/order; preserve any existing
      // title/subtitle from the current draft's sections.
      const prevSectionsById = new Map<string, { title?: string; subtitle?: string }>(
        (prev?.sections ?? []).map((s) => [s.id, { title: s.title, subtitle: s.subtitle }]),
      );
      const mergedSections: NominationPageSection[] = nextRows.map((row) => {
        const existing = prevSectionsById.get(row.id);
        return {
          ...row,
          ...(existing?.title != null ? { title: existing.title } : {}),
          ...(existing?.subtitle != null ? { subtitle: existing.subtitle } : {}),
        };
      });
      return { ...(prev ?? {}), sections: mergedSections };
    });
    setPageConfigDirty(true);
  }, []);

  const setHidden = useCallback((hidden: boolean) => {
    setPageConfigDraft((prev) => ({ ...(prev ?? {}), hidden }));
    setPageConfigDirty(true);
  }, []);

  const setActivitySpeed = useCallback((speed: number) => {
    setPageConfigDraft((prev) => ({ ...(prev ?? {}), activity_feed_speed: speed }));
    setPageConfigDirty(true);
  }, []);

  // ── Derived layout state ───────────────────────────────────────────────────
  const layoutRows = useMemo(() => buildLayoutRows(pageConfigDraft), [pageConfigDraft]);
  const hidden = pageConfigDraft?.hidden ?? false;
  const activitySpeed = pageConfigDraft?.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED;

  // ── Dirty tracking ──────────────────────────────────────────────────────────
  // True when there is anything to save: any content section whose draft diverges
  // from its loaded original, OR a page_config edit. Drives the Save button's
  // enabled state so it's disabled until the admin actually changes something.
  const dirty = useMemo(() => {
    if (pageConfigDirty || customTitleDirty) return true;
    return sections.some((s) => {
      const q = deriveSectionQueue(s, originals[s.id] ?? [], drafts[s.id] ?? []);
      return q.inserts.length + q.updates.length + q.deletes.length > 0;
    });
  }, [sections, originals, drafts, pageConfigDirty, customTitleDirty]);

  // A new edit after a save clears the "Saved" indicator (the Save button
  // re-enables via `dirty`).
  useEffect(() => {
    if (dirty) setJustSaved(false);
  }, [dirty]);

  // Save-gate: ids of dirty sections that contain invalid rows (per rowSchema).
  // Only dirty sections are checked, so pre-existing invalid data in an untouched
  // section never blocks an unrelated save. The modal blocks + toasts on these.
  const getInvalidSections = useCallback((): string[] => {
    const dirtySections = sections.filter((s) => {
      const q = deriveSectionQueue(s, originals[s.id] ?? [], drafts[s.id] ?? []);
      return q.inserts.length + q.updates.length + q.deletes.length > 0;
    });
    return findInvalidSections(
      dirtySections.map((s) => ({ id: s.id, rowSchema: s.review?.rowSchema })),
      Object.fromEntries(dirtySections.map((s) => [s.id, drafts[s.id] ?? []])),
    );
  }, [sections, originals, drafts]);

  const save = useCallback(
    async (pageConfigInput?: { pageConfig: NominationPageConfig }) => {
      // Content section inputs — typed via map so a future union field rename fails at compile time.
      const contentInputs: SectionSaveInput[] = sections
        .map((s) => ({
          sectionId: s.id,
          queue: deriveSectionQueue(s, originals[s.id] ?? [], drafts[s.id] ?? []),
          postAsDlogos: postAsDlogos[s.id] !== false,
          ctx: toSeedClientContext(context),
        }))
        .filter((i) => i.queue.inserts.length + i.queue.updates.length + i.queue.deletes.length > 0);

      // Resolve final page_config: explicit override takes precedence, then dirty draft.
      const resolvedPageConfigInput =
        pageConfigInput ?? (pageConfigDirty ? { pageConfig: pageConfigDraft } : undefined);

      // The page_config save row also carries the custom_title page heading (same
      // table row, same conflict key). Send the entry when EITHER the layout or the
      // title changed; include only the fields that actually changed so a title-only
      // edit doesn't clobber the layout and vice-versa.
      const pageConfigEntry: SectionSaveInput | null =
        resolvedPageConfigInput || customTitleDirty
          ? {
              sectionId: "page_config",
              ...(resolvedPageConfigInput ? { pageConfig: resolvedPageConfigInput.pageConfig } : {}),
              ...(customTitleDirty ? { customTitle, hasCustomTitle: true } : {}),
              ctx: toSeedClientContext(context),
            }
          : null;

      const allInputs: SectionSaveInput[] = [
        ...contentInputs,
        ...(pageConfigEntry ? [pageConfigEntry] : []),
      ];

      if (allInputs.length === 0) return;
      await saves.submit(allInputs);
    },
     
    [sections, originals, drafts, postAsDlogos, context, saves, pageConfigDirty, pageConfigDraft, customTitle, customTitleDirty],
  );

  return {
    sections,
    bySection,
    drafts,
    setSectionDraft,
    postAsDlogos,
    setPostAsDlogos,
    pageConfigDraft,
    pageConfigLoaded,
    layoutRows,
    hidden,
    activitySpeed,
    customTitle,
    setCustomTitle,
    setSectionTitle,
    setSectionSubtitle,
    clearSectionTitles,
    setLayoutRows,
    setHidden,
    setActivitySpeed,
    dirty,
    justSaved,
    reloading,
    getInvalidSections,
    save,
    saves,
  };
}
