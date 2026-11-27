import { useEffect, useState } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/atoms/button/Button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { PodcastBase, PodcastPageConfig, PodcastPageSection, SectionId } from "@/interfaces/podcast";
import { SECTION_IDS } from "@/interfaces/podcast";
import {
  DEFAULT_V2_SECTIONS,
  DEFAULT_V3_SECTIONS,
  DEFAULT_V3_HERO,
  DEFAULT_V3_HERO_SECTIONS,
} from "@/lib/podcast/defaults";

// ── V2 config ─────────────────────────────────────────────────────────────────

// V3-only ids are filtered out rather than left to render a toggle for a
// section the V2 page has no renderer for.
const V3_ONLY_IDS: SectionId[] = ["spotlight", "share", "activity_chiron", "spin", "swipe"];
const V2_SECTION_IDS = SECTION_IDS.filter((id) => !V3_ONLY_IDS.includes(id));

const V2_SECTION_LABELS: Record<SectionId, string> = {
  latest_episodes:      "Latest Episodes",
  community_highlights: "Community Highlights",
  topics_questions:     "Topics & Questions",
  guest_suggestions:    "Guest Suggestions",
  dive_deeper:          "Dive Deeper",
  spotlight:            "Spotlight Episode", // V3-only, won't be shown in V2
  top_fans:             "Top Fans",          // V3-only, won't be shown in V2
  share:                "Share",             // V3-only, won't be shown in V2
  activity_chiron:      "Kairon (live activity)", // V3-only, won't be shown in V2
  spin:                 "Spin",              // V3-only, won't be shown in V2
  swipe:                "Swipe",             // V3-only, won't be shown in V2
};

// ── V3 config ─────────────────────────────────────────────────────────────────

const V3_SECTION_IDS: SectionId[] = [
  "activity_chiron",
  "spin",
  "guest_suggestions",
  "swipe",
  "topics_questions",
  "community_highlights",
  "spotlight",
  "latest_episodes",
  "top_fans",
  "dive_deeper",
  "share",
];

const V3_SECTION_LABELS: Partial<Record<SectionId, string>> = {
  activity_chiron:      "Kairon (live activity)",
  spin:                 "Spin",
  guest_suggestions:    "Guest Nominations",
  swipe:                "Swipe",
  topics_questions:     "Topics & Questions",
  community_highlights: "Community Highlights",
  spotlight:            "Featured Episode",
  latest_episodes:      "Latest Episodes",
  top_fans:             "Featured Fans",
  dive_deeper:          "Dive Deeper",
  share:                "Share",
};

// ── V3 Hero sub-sections ──────────────────────────────────────────────────────

type HeroSectionId = "stats" | "activity_feed";

const V3_HERO_SECTION_LABELS: Record<HeroSectionId, string> = {
  activity_feed: "Activity feed",
  stats:         "Stats bar",
};

// ── Component ─────────────────────────────────────────────────────────────────

interface EditPageLayoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcast: Pick<PodcastBase, "id" | "name"> & { page_config?: PodcastPageConfig | null };
  pageVariant?: string; // "v3" for V3 layout, anything else for V2
  onSuccess?: (config: PodcastPageConfig) => void;
}

export function EditPageLayoutModal({
  open,
  onOpenChange,
  podcast,
  pageVariant,
  onSuccess,
}: EditPageLayoutModalProps) {
  const { accessToken } = useAccessToken();
  const { toast } = useToast();
  const isV3 = pageVariant === "v3";

  const sectionIds = isV3 ? V3_SECTION_IDS : V2_SECTION_IDS;
  const sectionLabels = isV3 ? V3_SECTION_LABELS : V2_SECTION_LABELS;
  const defaultSections = isV3 ? DEFAULT_V3_SECTIONS : DEFAULT_V2_SECTIONS;

  const initialSections = (): PodcastPageSection[] => {
    const saved = podcast.page_config?.sections;
    if (saved?.length) {
      // Only keep sections relevant to this variant; add any missing ones at the end.
      // A section absent from the saved config falls back to its canonical default
      // visibility (e.g. community_highlights defaults to off) — never a fabricated
      // `true`, which would misrepresent the actual page state in the toggles.
      const defaultVisible = new Map(defaultSections.map((s) => [s.id, s.visible]));
      const savedIds = new Set(saved.map((s) => s.id));
      const missing = sectionIds
        .filter((id) => !savedIds.has(id))
        .map((id, i) => ({ id, visible: defaultVisible.get(id) ?? true, order: saved.length + i + 1 }));
      return [...saved, ...missing]
        .filter((s) => sectionIds.includes(s.id as SectionId))
        .sort((a, b) => a.order - b.order);
    }
    return defaultSections;
  };

  const [hero, setHero] = useState<PodcastPageConfig["hero"]>(
    podcast.page_config?.hero ?? DEFAULT_V3_HERO
  );
  const [sections, setSections] = useState<PodcastPageSection[]>(initialSections);
  const [pledgeEnabled, setPledgeEnabled] = useState(
    podcast.page_config?.pledge_enabled ?? false
  );
  const [saving, setSaving] = useState(false);

  const initialHeroSections = (): Array<{ id: HeroSectionId; visible: boolean; order: number }> => {
    const saved = podcast.page_config?.hero?.hero_sections;
    if (saved?.length) {
      const savedIds = new Set(saved.map((s) => s.id));
      const missing = DEFAULT_V3_HERO_SECTIONS.filter((d) => !savedIds.has(d.id));
      return [...saved, ...missing].sort((a, b) => a.order - b.order);
    }
    return DEFAULT_V3_HERO_SECTIONS;
  };

  const [heroSections, setHeroSections] = useState(initialHeroSections);

  // Re-derive editing state from the current page_config every time the modal
  // opens (and whenever page_config changes while open). The modal is mounted
  // eagerly — before the admin opens it, and it stays mounted across opens — so
  // without this, the `useState` initializers would freeze the toggles to the
  // page_config snapshot captured at first mount. They'd then never reflect a
  // later change: a save, a V2/V3 variant switch, or the admin-only
  // revalidation that replaces a stale edge-cached config on load.
  useEffect(() => {
    if (!open) return;
    setHero(podcast.page_config?.hero ?? DEFAULT_V3_HERO);
    setSections(initialSections());
    setHeroSections(initialHeroSections());
    setPledgeEnabled(podcast.page_config?.pledge_enabled ?? false);
    // initialSections/initialHeroSections are recomputed each render from the
    // latest props; re-run only when the modal opens or page_config changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, podcast.page_config]);

  const handleReset = () => {
    setHero(DEFAULT_V3_HERO);
    setSections(defaultSections);
    setHeroSections(DEFAULT_V3_HERO_SECTIONS);
  };

  const moveHeroSection = (index: number, direction: "up" | "down") => {
    const next = [...heroSections];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= next.length) return;
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
    setHeroSections(next.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const toggleHeroSection = (id: HeroSectionId, visible: boolean) => {
    setHeroSections(heroSections.map((s) => (s.id === id ? { ...s, visible } : s)));
  };

  const moveSection = (index: number, direction: "up" | "down") => {
    const next = [...sections];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= next.length) return;
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
    setSections(next.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const toggleSection = (id: SectionId, visible: boolean) => {
    setSections(sections.map((s) => (s.id === id ? { ...s, visible } : s)));
  };

  const handleSave = async () => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }

    const heroWithSections: PodcastPageConfig["hero"] = isV3
      ? { ...hero, hero_sections: heroSections }
      : hero;
    // Saved as shown, numbered from 1 (the PATCH route rejects the defaults' below-zero orders).
    const numbered = sections.map((s, i) => ({ ...s, order: i + 1 }));
    const config: PodcastPageConfig = { ...(podcast.page_config ?? {}), hero: heroWithSections, sections: numbered, pledge_enabled: pledgeEnabled };

    setSaving(true);
    try {
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ page_config: config }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ variant: "destructive", title: data.error || "Failed to save layout" });
        return;
      }
      toast({ title: "Layout saved" });
      onSuccess?.(config);
      onOpenChange(false);
    } catch {
      toast({ variant: "destructive", title: "Failed to save layout" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Customize Layout{isV3 ? " (V3)" : ""}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-2">
          {/* Hero configuration */}
          <div className="space-y-3">
            <p className="text-sm font-medium">Hero</p>
            <div className="space-y-2 pl-1">
              {isV3 ? (
                <>
                  {/* Hero sub-section order */}
                  <p className="text-xs font-medium text-muted-foreground pt-1">Hero layout</p>
                  <div className="space-y-1 pl-1">
                    {heroSections.map((section, index) => (
                      <div
                        key={section.id}
                        className="flex items-center gap-2 rounded-md border px-3 py-2"
                      >
                        <div className="flex flex-col">
                          <button
                            onClick={() => moveHeroSection(index, "up")}
                            disabled={index === 0}
                            className="text-muted-foreground hover:text-foreground disabled:opacity-20"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => moveHeroSection(index, "down")}
                            disabled={index === heroSections.length - 1}
                            className="text-muted-foreground hover:text-foreground disabled:opacity-20"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="flex-1 text-sm">{V3_HERO_SECTION_LABELS[section.id]}</span>
                        <Switch
                          checked={section.visible}
                          onCheckedChange={(val) => toggleHeroSection(section.id, val)}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Stats detail toggles (shown when stats section is visible) */}
                  {heroSections.find((s) => s.id === "stats")?.visible !== false && (
                    <>
                      <p className="text-xs font-medium text-muted-foreground pt-2">Stats</p>
                      {(
                        [
                          ["show_stat_nominations", "Guest nominations"],
                          ["show_stat_votes", "Total votes"],
                          ["show_stat_questions", "Questions asked"],
                          ["show_stat_fans", "Active fans"],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className="flex items-center justify-between gap-3 pl-2">
                          <span className="text-sm text-muted-foreground">{label}</span>
                          <Switch
                            checked={hero[key] !== false}
                            onCheckedChange={(val) => setHero({ ...hero, [key]: val })}
                          />
                        </div>
                      ))}
                    </>
                  )}

                  {/* Activity feed speed (shown when activity feed section is visible) */}
                  {heroSections.find((s) => s.id === "activity_feed")?.visible !== false && (
                    <div className="flex items-center justify-between gap-3 pl-2 pt-1">
                      <span className="text-sm text-muted-foreground">Carousel speed (px/s)</span>
                      <input
                        type="number"
                        min={5}
                        max={200}
                        step={5}
                        value={hero.activity_feed_speed ?? 30}
                        onChange={(e) => setHero({ ...hero, activity_feed_speed: Math.max(5, Math.min(200, Number(e.target.value))) })}
                        className="w-20 rounded-md border border-input bg-background px-2 py-1 text-sm text-right"
                      />
                    </div>
                  )}
                </>
              ) : (
                (
                  [
                    ["show_stats", "Show stats (nominees, votes, topics, questions)"],
                    ["show_top_nominees", "Show top nominees"],
                    ["show_activity_feed", "Show activity feed"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <Switch
                      checked={!!hero[key]}
                      onCheckedChange={(val) => setHero({ ...hero, [key]: val })}
                    />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Section ordering */}
          <div className="space-y-3">
            <p className="text-sm font-medium">Sections</p>
            <div className="space-y-1">
              {sections.map((section, index) => (
                <div
                  key={section.id}
                  className="flex items-center gap-2 rounded-md border px-3 py-2"
                >
                  <div className="flex flex-col">
                    <button
                      onClick={() => moveSection(index, "up")}
                      disabled={index === 0}
                      className="text-muted-foreground hover:text-foreground disabled:opacity-20"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => moveSection(index, "down")}
                      disabled={index === sections.length - 1}
                      className="text-muted-foreground hover:text-foreground disabled:opacity-20"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="flex-1 text-sm">
                    {sectionLabels[section.id as SectionId] ?? section.id}
                  </span>

                  <Switch
                    checked={section.visible}
                    onCheckedChange={(val) => toggleSection(section.id as SectionId, val)}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

          {/* Features */}
          <div className="space-y-3">
            <p className="text-sm font-medium">Features</p>
            <div className="flex items-center justify-between gap-3 pl-2">
              <div>
                <span className="text-sm text-muted-foreground">Pledge flow</span>
                <p className="text-xs text-muted-foreground/60">Enable the Vote → Pledge → Rally flow with split pledges and verified organizations</p>
              </div>
              <Switch
                checked={pledgeEnabled}
                onCheckedChange={(val) => setPledgeEnabled(val)}
              />
            </div>
          </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={handleReset} disabled={saving}>
            Reset to default
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
