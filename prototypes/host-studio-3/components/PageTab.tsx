"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { PodcastGradientBorder } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import type { StudioState } from "./useStudio";

interface PageTabProps {
  studio: StudioState;
}

const PLATFORMS = ["X", "YouTube", "Instagram", "TikTok", "Website"];

const INPUT =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white";
const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";
const LABEL = "block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400";

/** Accessible switch — a button with role="switch", not a checkbox hack. */
function Switch({
  on,
  onToggle,
  label,
  testId,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-switch={testId}
      onClick={onToggle}
      className={`relative h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
        on ? "bg-dld-violet" : "bg-gray-300 dark:bg-gray-600"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`}
      />
    </button>
  );
}

export function PageTab({ studio }: PageTabProps) {
  const [platform, setPlatform] = useState(PLATFORMS[0] ?? "X");
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  const visible = studio.sections.filter((s) => s.visible);

  const handleAddLink = () => {
    if (!url.startsWith("https://")) {
      setUrlError("Links must start with https://");
      return;
    }
    setUrlError(null);
    studio.addSocialLink(platform, url.trim());
    setUrl("");
  };

  return (
    <div className="space-y-6">
      <div>
        <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Your public page</span>
        <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
          The first thing they read
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Everything here changes what fans see at dlogos.xyz/podcasts/{studio.data.podcast.slug}.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* ── Editor ── */}
        <div className="space-y-4">
          <section className={CARD}>
            <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">Hero</h3>
            <div className="mt-4 space-y-4">
              <div>
                <label className={LABEL} htmlFor="hero-title">
                  Title
                </label>
                <input
                  id="hero-title"
                  data-hero-title
                  type="text"
                  value={studio.heroTitle}
                  onChange={(e) => studio.setHeroTitle(e.target.value)}
                  className={`${INPUT} mt-1.5`}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="hero-description">
                  Description
                </label>
                <textarea
                  id="hero-description"
                  data-hero-description
                  rows={3}
                  value={studio.heroDescription}
                  onChange={(e) => studio.setHeroDescription(e.target.value)}
                  className={`${INPUT} mt-1.5 resize-y`}
                />
              </div>
            </div>
          </section>

          <section className={CARD}>
            <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Sections</span>
            <h3 className="font-author hs3-h-card mt-2 text-gray-900 dark:text-white">What appears, and in what order</h3>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Hidden sections disappear for everyone, including you.
            </p>
            <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/5">
              {studio.sections.map((s, i) => (
                <li key={s.id} data-section-row={s.id} className="flex items-center gap-3 py-2.5">
                  <GripVertical aria-hidden className="h-4 w-4 flex-shrink-0 text-gray-300 dark:text-gray-600" />
                  <span
                    className={`min-w-0 flex-1 text-sm ${
                      s.visible ? "text-gray-800 dark:text-gray-100" : "text-gray-400 dark:text-gray-500"
                    }`}
                  >
                    {s.label}
                  </span>
                  <button
                    type="button"
                    aria-label={`Move ${s.label} up`}
                    data-section-up={s.id}
                    disabled={i === 0}
                    onClick={() => studio.reorderSection(s.id, -1)}
                    className="rounded p-1 text-gray-400 transition-colors hover:text-gray-900 disabled:opacity-30 dark:hover:text-white"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${s.label} down`}
                    data-section-down={s.id}
                    disabled={i === studio.sections.length - 1}
                    onClick={() => studio.reorderSection(s.id, 1)}
                    className="rounded p-1 text-gray-400 transition-colors hover:text-gray-900 disabled:opacity-30 dark:hover:text-white"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <Switch
                    on={s.visible}
                    onToggle={() => studio.toggleSection(s.id)}
                    label={`${s.label} visible`}
                    testId={`section-${s.id}`}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section className={CARD}>
            <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Social links</span>
            <h3 className="font-author hs3-h-card mt-2 text-gray-900 dark:text-white">Where else fans can find you</h3>
            <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/5">
              {studio.socialLinks.map((l) => (
                <li key={l.id} data-social-row={l.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-28 flex-shrink-0 text-sm font-medium text-gray-800 dark:text-gray-100">
                    {l.platform}
                  </span>
                  <span className="font-mono min-w-0 flex-1 truncate text-xs text-gray-500 dark:text-gray-400">
                    {l.url}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${l.platform} link`}
                    data-remove-social={l.id}
                    onClick={() => studio.removeSocialLink(l.id)}
                    className="rounded p-1 text-gray-400 transition-colors hover:text-rose-500"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>

            {/* `relative` is load-bearing: Tailwind's .sr-only is
                position:absolute with no top/left, so without a positioned
                ancestor its containing block becomes the document and its
                static position (far down the page) grows documentElement
                .scrollHeight — which lets the window scroll behind an
                overflow:hidden body, with no scrollbar to get back. */}
            <div className="relative mt-4 flex flex-wrap items-start gap-2 border-t border-gray-100 pt-4 dark:border-white/5">
              <label className="sr-only" htmlFor="social-platform">
                Platform
              </label>
              <select
                id="social-platform"
                data-social-platform
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="social-url">
                URL
              </label>
              <input
                id="social-url"
                data-social-url
                type="url"
                placeholder="https://…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className={`${INPUT} min-w-0 flex-1`}
              />
              <Button variant="secondary" size="sm" data-add-social onClick={handleAddLink}>
                Add
              </Button>
              {urlError && (
                <p data-social-error className="w-full text-xs text-rose-600 dark:text-rose-400">
                  {urlError}
                </p>
              )}
            </div>
          </section>

          <section className={CARD}>
            <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Support settings</span>
            <h3 className="font-author hs3-h-card mt-2 text-gray-900 dark:text-white">What fans can put behind a name</h3>
            <ul className="mt-4 space-y-3">
              <li className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-gray-800 dark:text-gray-100">Boosts (charged now)</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Fans can pay to push a campaign further, straight away.
                  </div>
                </div>
                <Switch
                  on={studio.boostEnabled}
                  onToggle={() => studio.setBoostEnabled(!studio.boostEnabled)}
                  label="Boosts enabled"
                  testId="boost"
                />
              </li>
              <li className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-gray-800 dark:text-gray-100">
                    Pledges (charged only if the episode happens)
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Fans commit now; nothing is charged unless it happens.
                  </div>
                </div>
                <Switch
                  on={studio.pledgeEnabled}
                  onToggle={() => studio.setPledgeEnabled(!studio.pledgeEnabled)}
                  label="Pledges enabled"
                  testId="pledge"
                />
              </li>
            </ul>
          </section>

          {studio.pageDirty && (
            <div
              data-save-bar
              className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dld-violet/30 bg-white p-4 shadow-lg dark:bg-gray-900"
            >
              <span className="text-sm text-gray-700 dark:text-gray-200">You have unsaved page changes</span>
              <Button size="sm" data-save-page onClick={() => studio.savePage()}>
                Save changes
              </Button>
            </div>
          )}
        </div>

        {/* ── Live preview ── */}
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="font-mono mb-2 text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            Live preview · this is what fans see
          </div>

          <PodcastGradientBorder className="!rounded-2xl">
            <div className="max-h-[70vh] overflow-y-auto rounded-[14px] bg-[#FAFAF8] p-4 dark:bg-[#0d0d12]">
              {/* Hero */}
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */}
                <img
                  src={imageUrlOr(studio.data.podcast.imageUrl ?? undefined, "")}
                  alt={studio.data.podcast.name}
                  className="h-10 w-10 flex-shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                    {studio.data.podcast.name}
                  </div>
                  <h4
                    data-preview-title
                    className="font-author mt-0.5 text-base font-semibold leading-snug tracking-[-0.02em] text-gray-900 dark:text-white"
                  >
                    {studio.heroTitle}
                  </h4>
                </div>
              </div>
              <p
                data-preview-description
                className="mt-2 text-[11px] leading-relaxed text-gray-600 dark:text-gray-400"
              >
                {studio.heroDescription}
              </p>

              {/* Support buttons mirror the toggles */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="rounded-md bg-dld-violet px-2.5 py-1 text-[10px] font-semibold text-white">
                  Vote
                </span>
                {studio.boostEnabled && (
                  <span
                    data-preview-boost
                    className="rounded-md border border-[#947845]/40 px-2.5 py-1 text-[10px] font-semibold text-[#947845] dark:border-[#FFCC5F]/40 dark:text-[#FFCC5F]"
                  >
                    Boost
                  </span>
                )}
                {studio.pledgeEnabled && (
                  <span
                    data-preview-pledge
                    className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    Pledge
                  </span>
                )}
              </div>

              {/* One band per visible section, in current order */}
              <div className="mt-4 space-y-2.5">
                {visible
                  .filter((s) => s.id !== "hero")
                  .map((s) => (
                    <div
                      key={s.id}
                      data-preview-section={s.id}
                      className="rounded-lg border border-gray-200 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
                        {s.label}
                      </div>
                      <div className="mt-2 space-y-1.5" aria-hidden>
                        <div className="h-2 w-full rounded bg-gray-200 dark:bg-white/10" />
                        <div className="h-2 w-3/5 rounded bg-gray-200 dark:bg-white/10" />
                      </div>
                    </div>
                  ))}
              </div>

              {/* Socials */}
              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-gray-200 pt-3 dark:border-white/10">
                {studio.socialLinks.map((l) => (
                  <span
                    key={l.id}
                    data-preview-social={l.id}
                    className="rounded border border-gray-200 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-gray-500 dark:border-white/10 dark:text-gray-400"
                  >
                    {l.platform}
                  </span>
                ))}
              </div>
            </div>
          </PodcastGradientBorder>
        </aside>
      </div>
    </div>
  );
}
