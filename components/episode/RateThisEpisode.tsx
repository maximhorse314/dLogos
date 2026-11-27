import React, { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { useEpisodeRatings } from "@/hooks/useEpisodeRatings";
import { useMyEpisodeRating, useRateEpisode } from "@/hooks/queries/useEpisodeRating";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useShare } from "@/hooks/useShare";

interface RateThisEpisodeProps {
  episodeId: string;
  episodeTitle: string;
  shareUrl: string;
}

const STAR_LABELS = ["Poor", "Fair", "Good", "Great", "Excellent"];

/**
 * Rate/update an episode. The user's existing rating hydrates from the shared
 * TanStack cache (`episodeKeys.myRating`), so stars are pre-filled on load,
 * survive submits, and stay in sync between the desktop and mobile rails.
 * Clicking a star on an existing rating enters update mode.
 */
export function RateThisEpisode({ episodeId, episodeTitle, shareUrl }: RateThisEpisodeProps) {
  const { userSignedIn } = useAuthState();
  const { mutate: refreshSummary } = useEpisodeRatings(episodeId);
  const { data: mine } = useMyEpisodeRating(episodeId);
  const rate = useRateEpisode(episodeId);

  const [hovered, setHovered] = useState(0);
  const [selected, setSelected] = useState(0);
  const [review, setReview] = useState("");
  const [editing, setEditing] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seed the local draft from the server rating once (don't clobber edits).
  const seeded = useRef(false);
  useEffect(() => {
    if (mine && !seeded.current) {
      seeded.current = true;
      setSelected(mine.stars);
      setReview(mine.review ?? "");
    }
  }, [mine]);

  const hasRating = !!mine;
  const viewMode = hasRating && !editing;
  const displayStars = viewMode ? mine!.stars : hovered || selected;

  // Share the rating through the chokepoint — mechanics + share_v1:content_share.
  const shareStars = mine?.stars ?? selected;
  const ratingStarString =
    "★".repeat(Math.floor(shareStars)) +
    (shareStars % 1 ? "½" : "") +
    "☆".repeat(5 - Math.ceil(shareStars));
  const { share, copied } = useShare({
    target: { kind: "content", contentType: "episode", contentId: episodeId, title: episodeTitle, url: shareUrl },
    surface: "episode_rating",
    url: shareUrl,
    text: `I rated "${episodeTitle}" ${ratingStarString} on dLogos`,
  });

  function handleStarClick(star: number) {
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    setSelected(star);
    if (viewMode) setEditing(true);
  }

  function handleSubmit() {
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    if (!selected) return;
    setError(null);
    rate.mutate(
      { stars: selected, review: review.trim() || undefined },
      {
        onSuccess: () => {
          setEditing(false);
          void refreshSummary();
        },
        onError: (e) =>
          setError(e instanceof Error ? e.message : "Failed to submit rating"),
      }
    );
  }

  const starIcons = Array.from({ length: 5 }, (_, i) => i + 1);

  return (
    <>
      <div className="space-y-4">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">
          {hasRating ? "Your rating" : "Rate this episode"}
        </p>

        {/* Star row — half-star grid: each star has left (.5) / right (full)
            hit zones; fill renders full / half / none. Always visible; filled
            with the saved rating in view mode. */}
        <div className="flex gap-1" onMouseLeave={() => setHovered(0)}>
          {starIcons.map((star) => {
            const fill =
              displayStars >= star ? "full" : displayStars >= star - 0.5 ? "half" : "none";
            return (
              <span
                key={star}
                data-testid="star-cell"
                data-filled={fill}
                className="relative inline-block p-0.5 transition-transform hover:scale-110"
              >
                <Star
                  className={`w-7 h-7 ${
                    fill === "none" ? "text-gray-300 dark:text-gray-600" : "text-dld-goldInk/40"
                  }`}
                  strokeWidth={1.5}
                />
                {fill !== "none" && (
                  <span
                    className={`pointer-events-none absolute inset-0 p-0.5 overflow-hidden ${
                      fill === "half" ? "w-[58%]" : ""
                    }`}
                  >
                    <Star className="w-7 h-7 text-dld-goldInk fill-current" strokeWidth={1.5} />
                  </span>
                )}
                <button
                  aria-label={`${star - 0.5} stars`}
                  onClick={() => handleStarClick(star - 0.5)}
                  onMouseEnter={() => setHovered(star - 0.5)}
                  className="absolute inset-y-0 left-0 w-1/2"
                />
                <button
                  aria-label={`${star} star${star > 1 ? "s" : ""} — ${STAR_LABELS[star - 1]}`}
                  onClick={() => handleStarClick(star)}
                  onMouseEnter={() => setHovered(star)}
                  className="absolute inset-y-0 right-0 w-1/2"
                />
              </span>
            );
          })}
        </div>

        {displayStars > 0 && (
          <p className="text-xs text-gray-500">
            {displayStars % 1 ? `${displayStars} · ` : ""}
            {STAR_LABELS[Math.ceil(displayStars) - 1]}
          </p>
        )}

        {viewMode ? (
          <>
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              Thanks — your rating is in.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => share("x")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-black text-white text-sm font-medium hover:bg-gray-900 transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="white" xmlns="http://www.w3.org/2000/svg">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Share your rating
              </button>
              <button
                onClick={() => share("copy_link")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-dld-white/10 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-dld-violet/40 transition-colors"
              >
                {copied ? "Copied!" : "Copy episode link"}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Review textarea — appears once stars selected */}
            {selected > 0 && (
              <textarea
                value={review}
                onChange={(e) => setReview(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Add a written review (optional)"
                className="w-full rounded-lg border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-dld-violet/30 resize-none"
              />
            )}

            {error && <p className="text-xs text-red-500">{error}</p>}

            {selected > 0 && (
              <button
                onClick={handleSubmit}
                disabled={rate.isPending}
                className="w-full px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium hover:bg-dld-violet/90 disabled:opacity-60 disabled:cursor-wait transition-colors gradient-btn"
              >
                {rate.isPending ? "Submitting…" : hasRating ? "Update rating" : "Submit rating"}
              </button>
            )}
          </>
        )}
      </div>

      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to rate this episode"
        description="Create an account or sign in to leave a rating."
        allowEditEmail
      />
    </>
  );
}
