import React, { useId } from "react";
import s from "./ctaRail.module.css";
import {
  SHARE_CTA_LABEL_MAX,
  SHARE_CTA_URL_MAX,
  ShareCtaSettingsSchema,
  type ShareCardCtaConfig,
  type ShareCtaSettings,
} from "@/schemas/shareCardCta";
import { effectiveTemplateSettings } from "@/lib/share-templates/shared/ctaConfig";
import { siteLabelFor } from "@/lib/share-templates/shared/copy";
import { CANDIDATE_LABEL, type CandidateKind, type CtaStyle } from "@/lib/share-templates/shared/types";

/** What the rail is editing: the global defaults, or one template. */
export type CtaScope = "defaults" | CandidateKind;

type VisibleStyle = Exclude<CtaStyle, "none">;

export const CTA_STYLE_LABEL: Record<VisibleStyle, string> = {
  primary: "Primary (violet)",
  gold: "Gold pill",
  goldOutline: "Gold outline",
  secondary: "Secondary (soft)",
};
const STYLES = Object.keys(CTA_STYLE_LABEL) as VisibleStyle[];

/** The settings one layer holds (never undefined). */
export function settingsAt(config: ShareCardCtaConfig, scope: CtaScope): ShareCtaSettings {
  return (scope === "defaults" ? config.defaults : config.templates[scope]) ?? {};
}

/** The config with one field of one layer set (`undefined` = inherit, and the key is dropped). */
export function setSetting<K extends keyof ShareCtaSettings>(
  config: ShareCardCtaConfig,
  scope: CtaScope,
  key: K,
  value: ShareCtaSettings[K] | undefined,
): ShareCardCtaConfig {
  const next: ShareCtaSettings = { ...settingsAt(config, scope) };
  if (value === undefined || value === "") delete next[key];
  else next[key] = value;
  if (scope === "defaults") return { ...config, defaults: next };
  const templates = { ...config.templates };
  if (Object.keys(next).length) templates[scope] = next;
  else delete templates[scope];
  return { ...config, templates };
}

/** One line for a template's chip: what its card draws once every layer applies. */
export function ctaSummary(kind: CandidateKind, config: ShareCardCtaConfig): string {
  const t = effectiveTemplateSettings(kind, config);
  const parts: string[] = [];
  if (t.enabled === false) parts.push("Hidden");
  else {
    if (t.label) parts.push(`“${t.label}”`);
    if (t.style) parts.push(CTA_STYLE_LABEL[t.style].replace(/ \(.*\)$/, ""));
    if (t.align) parts.push(t.align === "center" ? "Centred" : "Left");
  }
  if (t.url) parts.push(siteLabelFor({ label: "", url: t.url }));
  return parts.length ? parts.join(" · ") : "Family design";
}

const FIELD_ERROR: Partial<Record<keyof ShareCtaSettings, string>> = {
  url: "Use a full link, like https://dlogos.xyz/jre",
  label: `Use 1 to ${SHARE_CTA_LABEL_MAX} characters`,
};

/** The first validation message per field, so a bad value blocks Save with a reason. */
export function settingsErrors(value: ShareCtaSettings): Partial<Record<keyof ShareCtaSettings, string>> {
  const parsed = ShareCtaSettingsSchema.safeParse(value);
  if (parsed.success) return {};
  const out: Partial<Record<keyof ShareCtaSettings, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as keyof ShareCtaSettings;
    if (field && !out[field]) out[field] = FIELD_ERROR[field] ?? issue.message;
  }
  return out;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: CtaScope;
  onScopeChange: (scope: CtaScope) => void;
  templates: CandidateKind[];
  draft: ShareCardCtaConfig;
  onDraftChange: (next: ShareCardCtaConfig) => void;
  status: "loading" | "error" | "ready";
  dirty: boolean;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
  /**
   * `floating` (the catalog): fixed to the viewport edge, a slim tab when closed.
   * `docked` (the Admin Hub, which is itself a dialog): a column beside the
   * gallery, sticky in the hub's scroll area, and nothing at all when closed:
   * each tile's Modify is the way in.
   */
  variant?: "floating" | "docked";
  /** An extra line under the hint (the hub says which tiles share the template). */
  note?: string;
}

/**
 * The CTA editor: a side rail beside the catalog, not a modal, so the cards it
 * edits stay in view and redraw as the admin types. Collapsed it is a slim tab
 * on the right edge. Editing either the global defaults or one template; every
 * field can be left to inherit, and the placeholder says what it inherits.
 */
export function CtaRail(p: Props) {
  const panelId = useId();
  const value = settingsAt(p.draft, p.scope);
  const inherited: ShareCtaSettings = p.scope === "defaults" ? {} : p.draft.defaults;
  const errors = settingsErrors(value);
  const isTemplate = p.scope !== "defaults";
  const set = <K extends keyof ShareCtaSettings>(key: K, v: ShareCtaSettings[K] | undefined) => p.onDraftChange(setSetting(p.draft, p.scope, key, v));

  const docked = p.variant === "docked";
  if (!p.open) {
    if (docked) return null;
    return (
      <button type="button" className={s.tab} aria-expanded={false} aria-controls={panelId} onClick={() => p.onOpenChange(true)}>
        CTA settings
        {p.dirty && <span className={s.dot} aria-label="unsaved changes" />}
      </button>
    );
  }

  const inheritName = isTemplate ? "Defaults" : "Card design";
  const segment = <T extends string>(label: string, current: T | undefined, options: Array<{ v: T | undefined; text: string }>, onPick: (v: T | undefined) => void) => (
    <div className={s.row}>
      <span className={s.label}>{label}</span>
      <div className={s.seg} role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.text} type="button" className={s.segBtn} aria-pressed={current === o.v} onClick={() => onPick(o.v)}>
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <aside id={panelId} className={docked ? s.docked : s.rail} aria-label="CTA settings" data-testid="cta-rail">
      <header className={s.head}>
        <div>
          <p className={s.eyebrow}>CTA settings</p>
          <select className={s.scope} value={p.scope} onChange={(ev) => p.onScopeChange(ev.target.value as CtaScope)} aria-label="Editing">
            <option value="defaults">All templates (defaults)</option>
            {p.templates.map((k) => (
              <option key={k} value={k}>
                {CANDIDATE_LABEL[k]}
                {p.draft.templates[k] ? " •" : ""}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className={s.collapse} aria-expanded aria-controls={panelId} aria-label="Collapse CTA settings" onClick={() => p.onOpenChange(false)}>
          ⟩
        </button>
      </header>

      <p className={s.hint}>
        {isTemplate
          ? "Only this template. Anything left on Defaults follows the defaults; a page's own override still wins."
          : "Every template, unless a template sets its own. A page's own override still wins."}
      </p>
      {p.note && <p className={s.hint}>{p.note}</p>}

      {p.status === "loading" && <p className={s.hint}>Loading saved settings…</p>}
      {p.status === "error" && <p className={s.error}>Couldn&apos;t load the saved settings. Saving now would replace them.</p>}

      <div className={s.fields}>
        {segment<"on" | "off">(
          "Button",
          value.enabled === undefined ? undefined : value.enabled ? "on" : "off",
          [
            { v: undefined, text: inheritName },
            { v: "on", text: "Show" },
            { v: "off", text: "Hide" },
          ],
          (v) => set("enabled", v === undefined ? undefined : v === "on"),
        )}

        <label className={s.row}>
          <span className={s.label}>Text</span>
          <input
            className={s.input}
            type="text"
            maxLength={SHARE_CTA_LABEL_MAX}
            value={value.label ?? ""}
            placeholder={inherited.label ?? "The card's own (Vote, Nominate, …)"}
            aria-invalid={!!errors.label}
            onChange={(ev) => set("label", ev.target.value || undefined)}
          />
          {errors.label && <span className={s.error}>{errors.label}</span>}
        </label>

        <label className={s.row}>
          <span className={s.label}>Style</span>
          <select className={s.input} value={value.style ?? ""} onChange={(ev) => set("style", (ev.target.value || undefined) as VisibleStyle | undefined)}>
            <option value="">{inherited.style ? `${inheritName}: ${CTA_STYLE_LABEL[inherited.style]}` : `${inheritName}`}</option>
            {STYLES.map((st) => (
              <option key={st} value={st}>
                {CTA_STYLE_LABEL[st]}
              </option>
            ))}
          </select>
        </label>

        {segment<"left" | "center">(
          "Location",
          value.align,
          [
            { v: undefined, text: inheritName },
            { v: "left", text: "Left" },
            { v: "center", text: "Centre" },
          ],
          (v) => set("align", v),
        )}

        <label className={s.row}>
          <span className={s.label}>Printed URL</span>
          <input
            className={s.input}
            type="url"
            maxLength={SHARE_CTA_URL_MAX}
            value={value.url ?? ""}
            placeholder={inherited.url ?? "https://dlogos.xyz"}
            aria-invalid={!!errors.url}
            onChange={(ev) => set("url", ev.target.value.trim() || undefined)}
          />
          <span className={errors.url ? s.error : s.hint}>
            {errors.url ?? `Printed in place of “dlogos.xyz” as ${siteLabelFor({ label: "", url: value.url ?? inherited.url })}. It's an image, so it can't be clicked.`}
          </span>
        </label>
      </div>

      <footer className={s.foot}>
        {isTemplate && p.draft.templates[p.scope as CandidateKind] && (
          <button
            type="button"
            className={s.linkBtn}
            onClick={() => {
              const templates = { ...p.draft.templates };
              delete templates[p.scope as CandidateKind];
              p.onDraftChange({ ...p.draft, templates });
            }}
          >
            Use defaults
          </button>
        )}
        <span className={s.spacer} />
        {p.dirty && (
          <button type="button" className={s.secondary} onClick={p.onDiscard} disabled={p.saving}>
            Discard
          </button>
        )}
        <button type="button" className={s.primary} onClick={p.onSave} disabled={!p.dirty || !p.canSave || p.saving}>
          {p.saving ? "Saving…" : "Save"}
        </button>
      </footer>
    </aside>
  );
}
