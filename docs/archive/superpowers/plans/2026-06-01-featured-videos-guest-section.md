# Featured Videos Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a curated, admin-featured "Featured Videos" strip under the supporters table on the guest nomination page, on by default, with an in-section admin curation control and a full-width encouraging empty state.

**Architecture:** A small pure helper splits the approved-video list into `featured` (admin `is_featured`) and `candidates` (unfeatured, admin-only). `NominationFeaturedVideosSection` renders featured tiles publicly, a full-width encouraging card when nothing is featured, and an admin candidate tray with ★/☆ toggles wired to the existing `toggleFeature(videoId)` API. The guest page passes that toggle and the default page-section visibility flips on.

**Tech Stack:** Next.js (Pages Router), TypeScript, React, TailwindCSS, lucide-react, Mux thumbnails, Jest + React Testing Library, Storybook.

> **Commits are DEFERRED for this repo.** dLogos follows a no-auto-commit rule — run the `git` steps below only once the user explicitly approves. Implement and verify first.

> **Workspace:** Implement in a git worktree off latest `origin/develop` (e.g. `.claude/worktrees/feature/featured-videos-guest-section`). Run all jest/tsc/eslint commands from **inside** the worktree. Scoped ESLint needs `--no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to .`.

---

## File Structure

- Create: `components/nomination/featuredVideos.ts` — pure `splitVideosForFeaturedSection` helper (featured vs candidates).
- Create: `components/nomination/__tests__/featuredVideos.test.ts` — unit tests for the helper.
- Modify: `components/nomination/NominationFeaturedVideosSection.tsx` — featured filter, `onToggleVideoFeature` prop, ★/☆ tile toggle, full-width empty card, admin candidate tray.
- Create: `components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx` — RTL tests for the render states.
- Create: `components/nomination/NominationFeaturedVideosSection.stories.tsx` — Storybook states.
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` — destructure `toggleFeature`, pass `onToggleVideoFeature` in the `featured_videos` case.
- Modify: `lib/nomination/defaults.ts:28` — `featured_videos` → `visible: true`.
- Create: `lib/nomination/__tests__/defaults.test.ts` — lock default-on requirement.

---

## Task 1: Pure split helper + unit tests

**Files:**
- Create: `components/nomination/featuredVideos.ts`
- Test: `components/nomination/__tests__/featuredVideos.test.ts`

- [ ] **Step 1: Write the failing test**

Create `components/nomination/__tests__/featuredVideos.test.ts`:

```ts
import { splitVideosForFeaturedSection } from "../featuredVideos";
import type { NominationVideo } from "@/hooks/useNominationVideos";

function makeVideo(overrides: Partial<NominationVideo>): NominationVideo {
  return {
    id: "v1",
    podcast_id: "p1",
    x_handle: "guest",
    signature_id: "s1",
    media_type: "video",
    mux_upload_id: null,
    mux_playback_id: "play1",
    mux_asset_id: null,
    status: "ready",
    moderation_status: "approved",
    rejection_reason: null,
    is_featured: false,
    created_at: "2026-06-01T00:00:00Z",
    ...overrides,
  };
}

describe("splitVideosForFeaturedSection", () => {
  it("puts featured playable videos in featured, not candidates", () => {
    const v = makeVideo({ id: "a", is_featured: true });
    const { featured, candidates } = splitVideosForFeaturedSection([v]);
    expect(featured.map((x) => x.id)).toEqual(["a"]);
    expect(candidates).toEqual([]);
  });

  it("puts unfeatured playable videos in candidates, not featured", () => {
    const v = makeVideo({ id: "b", is_featured: false });
    const { featured, candidates } = splitVideosForFeaturedSection([v]);
    expect(featured).toEqual([]);
    expect(candidates.map((x) => x.id)).toEqual(["b"]);
  });

  it("excludes videos without a mux_playback_id from both lists", () => {
    const a = makeVideo({ id: "a", is_featured: true, mux_playback_id: null });
    const b = makeVideo({ id: "b", is_featured: false, mux_playback_id: null });
    const { featured, candidates } = splitVideosForFeaturedSection([a, b]);
    expect(featured).toEqual([]);
    expect(candidates).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest components/nomination/__tests__/featuredVideos.test.ts`
Expected: FAIL — "Cannot find module '../featuredVideos'".

- [ ] **Step 3: Write the helper**

Create `components/nomination/featuredVideos.ts`:

```ts
import type { NominationVideo } from "@/hooks/useNominationVideos";

export interface FeaturedVideoSplit {
  /** Admin-featured, playable videos — shown to everyone in the strip. */
  featured: NominationVideo[];
  /** Approved-but-unfeatured, playable videos — the admin curation pool. */
  candidates: NominationVideo[];
}

/**
 * Split the approved video list into the admin-featured set (shown publicly in
 * the Featured Videos strip) and the unfeatured candidate pool (shown only to
 * admins so they can promote them). A video must have a mux_playback_id to be
 * playable — a "ready" row can briefly lack one while the Mux webhook lands, so
 * we exclude those from both lists.
 */
export function splitVideosForFeaturedSection(
  videos: NominationVideo[],
): FeaturedVideoSplit {
  const playable = videos.filter((v) => !!v.mux_playback_id);
  return {
    featured: playable.filter((v) => v.is_featured),
    candidates: playable.filter((v) => !v.is_featured),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest components/nomination/__tests__/featuredVideos.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit** *(deferred — see header)*

```bash
git add components/nomination/featuredVideos.ts components/nomination/__tests__/featuredVideos.test.ts
git commit -m "feat(nomination): add splitVideosForFeaturedSection helper"
```

---

## Task 2: Refactor the section — featured filter, empty card, admin tray, ★/☆ toggle

**Files:**
- Modify: `components/nomination/NominationFeaturedVideosSection.tsx` (full rewrite)
- Test: `components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx`

- [ ] **Step 1: Write the failing RTL test**

Create `components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx`:

```tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationFeaturedVideosSection } from "../NominationFeaturedVideosSection";
import type { NominationVideo } from "@/hooks/useNominationVideos";

function makeVideo(overrides: Partial<NominationVideo>): NominationVideo {
  return {
    id: "v1",
    podcast_id: "p1",
    x_handle: "guest",
    signature_id: "s1",
    media_type: "video",
    mux_upload_id: null,
    mux_playback_id: "play1",
    mux_asset_id: null,
    status: "ready",
    moderation_status: "approved",
    rejection_reason: null,
    is_featured: false,
    created_at: "2026-06-01T00:00:00Z",
    signature: {
      id: "s1",
      first_name: "Ada",
      last_name: "Lovelace",
      display_name: "Ada Lovelace",
      signer: { id: "u1", avatar_url: null },
    },
    ...overrides,
  };
}

describe("NominationFeaturedVideosSection", () => {
  it("shows the encouraging empty card and fires onAddYourVoice when nothing is featured", () => {
    const onAddYourVoice = jest.fn();
    render(
      <NominationFeaturedVideosSection
        videos={[]}
        speaker={null}
        onAddYourVoice={onAddYourVoice}
      />,
    );
    expect(screen.getByText(/Sign and share why you care/i)).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: /add your voice/i });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onAddYourVoice).toHaveBeenCalledTimes(1);
  });

  it("renders only featured videos and hides the empty card", () => {
    render(
      <NominationFeaturedVideosSection
        videos={[makeVideo({ id: "a", is_featured: true })]}
        speaker={null}
        onAddYourVoice={jest.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: /play video from Ada Lovelace/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Sign and share why you care/i)).not.toBeInTheDocument();
  });

  it("shows an admin candidate tray and features a video on star click", () => {
    const onToggleVideoFeature = jest.fn();
    render(
      <NominationFeaturedVideosSection
        videos={[makeVideo({ id: "cand", is_featured: false })]}
        speaker={null}
        isAdmin
        onAddYourVoice={jest.fn()}
        onToggleVideoFeature={onToggleVideoFeature}
      />,
    );
    expect(screen.getByText(/Feature supporter videos/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /feature this video/i }));
    expect(onToggleVideoFeature).toHaveBeenCalledWith("cand");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx`
Expected: FAIL — empty card text and admin tray don't exist yet (current component returns `null` for non-admin empty and renders all approved videos).

- [ ] **Step 3: Rewrite the component**

Replace the entire contents of `components/nomination/NominationFeaturedVideosSection.tsx` with:

```tsx
"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Megaphone, Mic, Star } from "lucide-react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "@/components/nomination/EditableSectionHeading";
import {
  EditableSectionSubheading,
  type EditableSectionSubheadingHandle,
} from "@/components/nomination/EditableSectionSubheading";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { generateDisplayName, getInitials } from "@/utils/utils";
import { splitVideosForFeaturedSection } from "@/components/nomination/featuredVideos";
import type { NominationVideo } from "@/hooks/useNominationVideos";
import type { UserIdentity } from "@/interfaces/petition";

// Lazy-load the playback dialog so the MUX player chunk is only fetched when a
// viewer actually taps a tile.
const TestimonialPlaybackDialog = dynamic(
  () =>
    import("@/components/podcast/v2/TestimonialPlaybackDialog").then(
      (m) => m.TestimonialPlaybackDialog,
    ),
  { ssr: false },
);

interface NominationFeaturedVideosSectionProps {
  videos: NominationVideo[];
  speaker: UserIdentity | null;
  userFirstName?: string;
  /** CTA handler — wires through to the engage quick-vote / record flow. */
  onAddYourVoice: () => void;
  isAdmin?: boolean;
  /** Admin-only: feature / unfeature a specific video by id. */
  onToggleVideoFeature?: (videoId: string) => void | Promise<void>;
  // Editable-heading hooks (spread from buildSectionTitleHandlers in the page)
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
}

const DEFAULT_TITLE = "Featured Videos";

interface PlaybackState {
  playbackId: string;
  mediaType: "video" | "audio";
  voterName: string;
  voterAvatarUrl?: string | null;
}

function getVoterName(video: NominationVideo): string {
  const sig = video.signature;
  if (!sig) return "Supporter";
  const fromDisplay = sig.display_name?.trim();
  if (fromDisplay) return fromDisplay;
  const composed = `${sig.first_name ?? ""} ${sig.last_name ?? ""}`.trim();
  return composed || "Supporter";
}

export function NominationFeaturedVideosSection({
  videos,
  speaker,
  userFirstName,
  onAddYourVoice,
  isAdmin,
  onToggleVideoFeature,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
}: NominationFeaturedVideosSectionProps) {
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);

  const { featured, candidates } = splitVideosForFeaturedSection(videos);
  const hasFeatured = featured.length > 0;
  const showCandidateTray = !!isAdmin && candidates.length > 0;

  const greetName = (userFirstName ?? "").trim();
  const speakerName = speaker ? generateDisplayName(speaker).trim() : "";
  const ctaPrompt = greetName
    ? `${greetName}, can you share why you care?`
    : speakerName
      ? `Can you share why ${speakerName} matters to you?`
      : "Can you share why you care?";
  const emptyHeadline = speakerName
    ? `Be the first to share why ${speakerName} matters`
    : "Sign and share why you care!";

  const openPlayback = (video: NominationVideo) =>
    setPlayback({
      playbackId: video.mux_playback_id!,
      mediaType: video.media_type,
      voterName: getVoterName(video),
      voterAvatarUrl: video.signature?.signer?.avatar_url ?? null,
    });

  return (
    <section className="pt-8 sm:pt-14 border-t border-gray-200 dark:border-white/10">
      <V3SectionHeader
        title={DEFAULT_TITLE}
        collapsible={false}
        subtitle={
          <EditableSectionSubheading
            ref={subheadingRef}
            defaultSubtitle={null}
            customSubtitle={customSubtitle}
            onSave={onSaveSubtitle}
          />
        }
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle={DEFAULT_TITLE}
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={onAddYourVoice}
              className="whitespace-nowrap"
            >
              <Megaphone className="w-4 h-4" />
              Add your voice
            </Button>
            {isAdmin && (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
              />
            )}
          </div>
        }
      >
        <div className="pt-4">
          {hasFeatured ? (
            <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-color:#7c3aed_transparent] [scrollbar-width:thin]">
              {featured.map((video) => (
                <VideoTile
                  key={video.id}
                  video={video}
                  onPlay={() => openPlayback(video)}
                  isAdmin={isAdmin}
                  onToggleFeature={onToggleVideoFeature}
                />
              ))}
              <AddYourVoiceTile prompt={ctaPrompt} onClick={onAddYourVoice} />
            </div>
          ) : (
            <FeaturedEmptyCard headline={emptyHeadline} onAddYourVoice={onAddYourVoice} />
          )}

          {showCandidateTray && (
            <AdminCandidateTray
              candidates={candidates}
              onPlay={openPlayback}
              onToggleFeature={onToggleVideoFeature}
            />
          )}
        </div>
      </V3SectionHeader>

      {playback && (
        <TestimonialPlaybackDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setPlayback(null);
          }}
          mediaType={playback.mediaType}
          playbackId={playback.playbackId}
          voterName={playback.voterName}
          voterAvatarUrl={playback.voterAvatarUrl}
        />
      )}
    </section>
  );
}

interface VideoTileProps {
  video: NominationVideo;
  onPlay: () => void;
  isAdmin?: boolean;
  /** Candidate tiles render dimmed until hovered. */
  dimmed?: boolean;
  onToggleFeature?: (videoId: string) => void | Promise<void>;
}

// Portrait tile: full-bleed poster (or audio gradient) behind a full-size play
// button, with a non-interactive voter chip and an optional admin star on top.
// Structured as a div with sibling buttons (not nested buttons) so the DOM stays
// valid and the star never triggers playback.
function VideoTile({ video, onPlay, isAdmin, dimmed, onToggleFeature }: VideoTileProps) {
  const voterName = getVoterName(video);
  const initials = getInitials(voterName);
  const posterUrl =
    video.media_type === "video" && video.mux_playback_id
      ? `https://image.mux.com/${video.mux_playback_id}/thumbnail.jpg?width=400&height=600&fit_mode=smartcrop`
      : null;
  const showStar = !!isAdmin && !!onToggleFeature;

  return (
    <div
      className={`group relative shrink-0 snap-start w-[148px] sm:w-[180px] aspect-[3/4] rounded-xl overflow-hidden border border-gray-200 dark:border-dld-white/10 bg-gray-100 dark:bg-dld-white/[0.04] ${
        dimmed ? "opacity-60 hover:opacity-100 transition-opacity" : ""
      }`}
    >
      {posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-dld-violet/30 to-dld-violet/10">
          <Mic className="w-10 h-10 text-dld-violet" />
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

      <button
        type="button"
        onClick={onPlay}
        aria-label={`Play ${video.media_type} from ${voterName}`}
        className="absolute inset-0 z-10 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-violet/60"
      />

      <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-20 flex items-center gap-2">
        <HexagonVoterAvatar
          src={video.signature?.signer?.avatar_url ?? undefined}
          alt={voterName}
          initials={initials}
          size="sm"
        />
        <span className="min-w-0 truncate text-xs font-semibold text-white drop-shadow">
          {voterName}
        </span>
      </div>

      {showStar && (
        <button
          type="button"
          onClick={() => onToggleFeature!(video.id)}
          aria-label={video.is_featured ? "Remove from featured" : "Feature this video"}
          title={video.is_featured ? "Remove from featured" : "Feature this video"}
          className="absolute top-2 right-2 z-30 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/55 hover:bg-black/70 text-dld-gold2 focus:outline-none focus:ring-2 focus:ring-dld-gold2/60"
        >
          <Star className={`w-4 h-4 ${video.is_featured ? "fill-current" : ""}`} />
        </button>
      )}
    </div>
  );
}

interface AddYourVoiceTileProps {
  prompt: string;
  onClick: () => void;
}

// Restrained CTA tile shown at the end of a populated strip.
function AddYourVoiceTile({ prompt, onClick }: AddYourVoiceTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group shrink-0 snap-start w-[200px] sm:w-[240px] aspect-[3/4] rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-dld-gold2/40 cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-gold2/40 transition-colors flex flex-col items-center justify-center gap-3 px-5 text-center"
      aria-label="Add your voice"
    >
      <Megaphone className="w-6 h-6 text-dld-gold2" />
      <p className="text-[15px] leading-relaxed text-gray-900 dark:text-white">{prompt}</p>
      <span className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-dld-gold2 text-black text-sm font-semibold">
        Add your voice
      </span>
    </button>
  );
}

interface FeaturedEmptyCardProps {
  headline: string;
  onAddYourVoice: () => void;
}

// Full-width encouraging card shown when no videos are featured yet — visible to
// everyone (visitors and admins).
function FeaturedEmptyCard({ headline, onAddYourVoice }: FeaturedEmptyCardProps) {
  return (
    <div className="w-full rounded-2xl border border-gray-200 dark:border-dld-white/10 bg-gradient-to-br from-dld-gold1/10 via-white to-white dark:from-dld-gold2/[0.06] dark:via-dld-white/[0.03] dark:to-dld-white/[0.03] px-6 py-10 sm:py-12 flex flex-col items-center text-center gap-4">
      <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-dld-gold2/15 text-dld-gold2">
        <Megaphone className="w-7 h-7" />
      </span>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">
          {headline}
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Record a short video telling everyone why this conversation should happen — your clip gets featured right here.
        </p>
      </div>
      <Button variant="primary" size="lg" onClick={onAddYourVoice} className="whitespace-nowrap">
        <Megaphone className="w-4 h-4" />
        Add your voice
      </Button>
    </div>
  );
}

interface AdminCandidateTrayProps {
  candidates: NominationVideo[];
  onPlay: (video: NominationVideo) => void;
  onToggleFeature?: (videoId: string) => void | Promise<void>;
}

// Admin-only tray of approved-but-unfeatured videos. Tapping a tile previews it;
// tapping the star promotes it into the public strip.
function AdminCandidateTray({ candidates, onPlay, onToggleFeature }: AdminCandidateTrayProps) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-gray-300 dark:border-dld-white/15 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        Feature supporter videos · tap the star to add to the strip
      </p>
      <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
        {candidates.map((video) => (
          <VideoTile
            key={video.id}
            video={video}
            onPlay={() => onPlay(video)}
            isAdmin
            dimmed
            onToggleFeature={onToggleFeature}
          />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit** *(deferred)*

```bash
git add components/nomination/NominationFeaturedVideosSection.tsx components/nomination/__tests__/NominationFeaturedVideosSection.test.tsx
git commit -m "feat(nomination): featured-only strip, empty card, admin video curation"
```

---

## Task 3: Wire the toggle into the guest page

**Files:**
- Modify: `pages/podcasts/[slug]/guests/[xHandle]/index.tsx` (destructure ~line 2278; `featured_videos` case ~line 4166)

- [ ] **Step 1: Destructure the video feature toggle**

Find (around line 2278):

```tsx
  const {
    approvedVideos,
    isLoading: isLoadingVideos,
  } = useNominationVideos(podcastId || undefined, speakerXHandle || undefined);
```

Replace with:

```tsx
  const {
    approvedVideos,
    isLoading: isLoadingVideos,
    toggleFeature: toggleVideoFeature,
  } = useNominationVideos(podcastId || undefined, speakerXHandle || undefined);
```

- [ ] **Step 2: Pass `onToggleVideoFeature` in the featured_videos case**

Find (around line 4166):

```tsx
                  case "featured_videos":
                    body = (
                      <NominationFeaturedVideosSection
                        videos={approvedVideos}
                        speaker={nominee}
                        userFirstName={userInfo?.first_name || ssrUserProfile?.first_name || undefined}
                        onAddYourVoice={handleOpenRecordFlow}
                        isAdmin={isAdmin}
                        {...buildSectionTitleHandlers("featured_videos", section)}
                      />
                    );
                    break;
```

Replace with:

```tsx
                  case "featured_videos":
                    body = (
                      <NominationFeaturedVideosSection
                        videos={approvedVideos}
                        speaker={nominee}
                        userFirstName={userInfo?.first_name || ssrUserProfile?.first_name || undefined}
                        onAddYourVoice={handleOpenRecordFlow}
                        isAdmin={isAdmin}
                        onToggleVideoFeature={async (videoId) => {
                          // Optimistic toast mirrors the supporters feature toggle;
                          // the hook's mutate() reconciles the actual flag.
                          const target = approvedVideos.find((v) => v.id === videoId);
                          const nextFeatured = !target?.is_featured;
                          toast.success(nextFeatured ? "Featured" : "Unfeatured");
                          try {
                            await toggleVideoFeature(videoId);
                          } catch (error) {
                            toast.error(nextFeatured ? "Failed to feature" : "Failed to unfeature");
                          }
                        }}
                        {...buildSectionTitleHandlers("featured_videos", section)}
                      />
                    );
                    break;
```

- [ ] **Step 3: Type-check the page**

Run: `npx tsc --noEmit`
Expected: PASS (no new errors from this file).

- [ ] **Step 4: Commit** *(deferred)*

```bash
git add "pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
git commit -m "feat(nomination): wire admin video feature toggle into guest page"
```

---

## Task 4: Default the section visible

**Files:**
- Modify: `lib/nomination/defaults.ts:28`
- Test: `lib/nomination/__tests__/defaults.test.ts`

- [ ] **Step 1: Write the failing test**

Create `lib/nomination/__tests__/defaults.test.ts`:

```ts
import { defaultVisibilityFor, DEFAULT_NOMINATION_SECTIONS } from "../defaults";

describe("nomination section defaults", () => {
  it("shows the featured_videos section by default", () => {
    expect(defaultVisibilityFor("featured_videos")).toBe(true);
  });

  it("keeps featured_videos directly after supporters", () => {
    const supporters = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "supporters");
    const featured = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "featured_videos");
    expect(featured!.order).toBe(supporters!.order + 1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest lib/nomination/__tests__/defaults.test.ts`
Expected: FAIL — first test expects `true`, currently `false`.

- [ ] **Step 3: Flip the default**

In `lib/nomination/defaults.ts`, change line 28 from:

```ts
  { id: "featured_videos",      visible: false, order: 12 },
```

to:

```ts
  { id: "featured_videos",      visible: true,  order: 12 },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest lib/nomination/__tests__/defaults.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit** *(deferred)*

```bash
git add lib/nomination/defaults.ts lib/nomination/__tests__/defaults.test.ts
git commit -m "feat(nomination): show Featured Videos section by default"
```

---

## Task 5: Storybook stories

**Files:**
- Create: `components/nomination/NominationFeaturedVideosSection.stories.tsx`

- [ ] **Step 1: Write the stories**

Create `components/nomination/NominationFeaturedVideosSection.stories.tsx`. Mock tiles use `media_type: "audio"` so they render the deterministic gradient/mic fallback (no external Mux image fetch):

```tsx
import type { Meta, StoryObj } from "@storybook/nextjs";
import { NominationFeaturedVideosSection } from "./NominationFeaturedVideosSection";
import type { NominationVideo } from "@/hooks/useNominationVideos";

function mockVideo(id: string, name: string, is_featured: boolean): NominationVideo {
  const [first_name, ...rest] = name.split(" ");
  return {
    id,
    podcast_id: "p1",
    x_handle: "guest",
    signature_id: `sig-${id}`,
    media_type: "audio",
    mux_upload_id: null,
    mux_playback_id: `play-${id}`,
    mux_asset_id: null,
    status: "ready",
    moderation_status: "approved",
    rejection_reason: null,
    is_featured,
    created_at: "2026-06-01T00:00:00Z",
    signature: {
      id: `sig-${id}`,
      first_name,
      last_name: rest.join(" "),
      display_name: name,
      signer: { id: `u-${id}`, avatar_url: null },
    },
  };
}

const meta: Meta<typeof NominationFeaturedVideosSection> = {
  title: "Nomination/FeaturedVideosSection",
  component: NominationFeaturedVideosSection,
  tags: ["autodocs"],
  args: {
    speaker: null,
    onAddYourVoice: () => {},
    onToggleVideoFeature: () => {},
  },
};
export default meta;

type Story = StoryObj<typeof NominationFeaturedVideosSection>;

export const EmptyVisitor: Story = {
  args: { videos: [] },
};

export const FeaturedVisitor: Story = {
  args: {
    videos: [
      mockVideo("a", "Ada Lovelace", true),
      mockVideo("b", "Alan Turing", true),
      mockVideo("c", "Grace Hopper", true),
    ],
  },
};

export const AdminCuration: Story = {
  args: {
    isAdmin: true,
    videos: [
      mockVideo("a", "Ada Lovelace", true),
      mockVideo("b", "Alan Turing", false),
      mockVideo("c", "Grace Hopper", false),
    ],
  },
};
```

- [ ] **Step 2: Verify the stories build**

Run: `npx tsc --noEmit`
Expected: PASS (no type errors in the story file).

- [ ] **Step 3: Commit** *(deferred)*

```bash
git add components/nomination/NominationFeaturedVideosSection.stories.tsx
git commit -m "docs(nomination): storybook states for Featured Videos section"
```

---

## Task 6: Final verification

- [ ] **Step 1: Run the new tests**

Run (from inside the worktree):
`npx jest components/nomination lib/nomination`
Expected: PASS — all helper, component, and defaults tests green.

- [ ] **Step 2: Type-check the whole project**

Run: `npx tsc --noEmit`
Expected: PASS (no new errors).

- [ ] **Step 3: Scoped ESLint on touched files**

Run:
```bash
npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . \
  components/nomination/featuredVideos.ts \
  components/nomination/NominationFeaturedVideosSection.tsx \
  components/nomination/NominationFeaturedVideosSection.stories.tsx \
  lib/nomination/defaults.ts
```
Expected: no errors.

- [ ] **Step 4: Report status to the user** (commits deferred until approval).

---

## Self-Review Notes

- **Spec coverage:** Req 1 (featured-only) → Tasks 1+2+3; Req 2 (admin control) → Task 2 (★/☆ tile + tray) + Task 3 (wiring); Req 3 (toggleable + default on) → Task 4 + existing layout modal; Req 4 (full-width empty card for everyone) → Task 2 `FeaturedEmptyCard` (component never returns `null`). Out-of-scope items (likes, "···", "View all") intentionally untouched.
- **Type consistency:** `onToggleVideoFeature: (videoId: string) => void | Promise<void>` used identically in props, page wiring, and tests. `NominationVideo` shape mirrors `hooks/useNominationVideos.ts`. `Button` uses only real sizes (`sm`, `lg`).
- **Valid DOM:** the tile is a `div` with sibling `button`s (play + star), not nested buttons — the star calls `onToggleFeature` and never triggers playback.
