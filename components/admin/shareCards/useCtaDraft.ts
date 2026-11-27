import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useShareCardCta } from "./useShareCardCta";
import { settingsErrors } from "./CtaRail";
import { effectiveTemplateSettings } from "@/lib/share-templates/shared/ctaConfig";
import { EMPTY_SHARE_CARD_CTA, type ShareCardCtaConfig } from "@/schemas/shareCardCta";
import type { CandidateKind } from "@/lib/share-templates/shared/types";

/** Key order is not meaning: a field set, cleared and set again is still unchanged. */
const canonical = (v: unknown): unknown =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]))
    : v;
export const sameConfig = (a: ShareCardCtaConfig, b: ShareCardCtaConfig) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** One template's slice of the config: what its cards draw with, compared by value (CandidateCanvas). */
export const sliceFor = (kind: CandidateKind, config: ShareCardCtaConfig): ShareCardCtaConfig => ({
  defaults: effectiveTemplateSettings(kind, config),
  templates: {},
});

/**
 * The site-wide CTA config as an editor holds it: the saved config, a draft over
 * it, and a preview that follows the draft a beat behind the keyboard (a
 * defaults edit redraws every card on screen). Shared by the catalog and the
 * Admin Hub so both editors save, validate and preview the same way.
 *
 * `preview` is null until the saved config has loaded: a card handed null-ness
 * as `undefined` reads the saved config itself rather than drawing an empty one.
 * `enabled: false` (a podcast manager's hub: the config is admin-only) reads nothing.
 */
export function useCtaDraft(enabled = true) {
  const { query, save } = useShareCardCta(enabled);
  const saved = query.data ?? EMPTY_SHARE_CARD_CTA;
  const [draft, setDraft] = useState<ShareCardCtaConfig>(EMPTY_SHARE_CARD_CTA);
  const seeded = useRef(false);
  useEffect(() => {
    if (!seeded.current && query.data) {
      setDraft(query.data);
      seeded.current = true;
    }
  }, [query.data]);

  const [preview, setPreview] = useState<ShareCardCtaConfig | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const t = setTimeout(() => setPreview(draft), 200);
    return () => clearTimeout(t);
  }, [draft, query.data]);

  const dirty = !!query.data && !sameConfig(draft, saved);
  const valid = [draft.defaults, ...Object.values(draft.templates)].every((v) => Object.keys(settingsErrors(v)).length === 0);

  useEffect(() => {
    if (!dirty) return;
    const warn = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const commit = () =>
    save.mutate(draft, {
      onSuccess: ({ data, message }) => {
        setDraft(data.config);
        toast.success(message ?? "CTA settings saved.");
      },
      onError: (err) => toast.error(err instanceof Error ? err.message : "Couldn't save the CTA settings."),
    });

  return {
    draft,
    setDraft,
    preview,
    dirty,
    status: (query.isError ? "error" : query.data ? "ready" : "loading") as "error" | "ready" | "loading",
    saving: save.isPending,
    canSave: valid && !!query.data,
    save: commit,
    discard: () => setDraft(saved),
  };
}
