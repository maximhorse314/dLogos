"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { rateEpisode } from "../../_lib/actions";
import { share, SIGN_IN, type ShareSpec } from "../primitives/delegated";
import { openHostDialog } from "./hostBridge";

const STAR_LABELS = ["Poor", "Fair", "Good", "Great", "Excellent"];

/**
 * "Rate this episode" — `components/episode/RateThisEpisode.tsx` (half-star
 * grid, optional review, update mode, share your rating) as a form island. The
 * viewer's rating and sign-in state arrive from the page's viewer hole (`mine`,
 * `isSignedIn`), the submit is the `rateEpisode` Server Action, shown at once (`useOptimistic`;
 * a failure takes it back and shows the action's message), and a success refreshes the page
 * (the Reviews section and the hero's average with it). Signed out, a star opens the sign-in dialog. The share buttons are the delegated `share()` controls.
 */
export function RateEpisodeForm({
  episodeId,
  episodeTitle,
  shareUrl,
  mine,
  isSignedIn,
}: {
  episodeId: string;
  episodeTitle: string;
  /** The canonical episode URL. */
  shareUrl: string;
  mine: { stars: number; review: string | null } | null;
  isSignedIn: boolean;
}) {
  const router = useRouter();
  // What the fan just saved, shown until the refreshed `mine` arrives.
  const [saved, setSaved] = useState<{ stars: number; review: string | null } | null>(null);
  const [current, showRating] = useOptimistic(saved ?? mine);
  const [hovered, setHovered] = useState(0);
  const [selected, setSelected] = useState(current?.stars ?? 0);
  const [review, setReview] = useState(current?.review ?? "");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const hasRating = !!current;
  const viewMode = hasRating && !editing;
  const displayStars = viewMode ? current!.stars : hovered || selected;

  const onStar = (star: number) => {
    if (!isSignedIn) return openHostDialog("auth", SIGN_IN.rate);
    setSelected(star);
    if (viewMode) setEditing(true);
  };

  const submit = () => {
    if (!isSignedIn) return openHostDialog("auth", SIGN_IN.rate);
    if (!selected) return;
    setError(null);
    const rating = { stars: selected, review: review.trim() || null };
    startTransition(async () => {
      showRating(rating);
      setEditing(false);
      const result = await rateEpisode({ episodeId, stars: selected, review });
      if (!result.success) {
        setEditing(true);
        if (result.error === "sign_in") openHostDialog("auth", SIGN_IN.rate);
        else setError(result.message ?? "Failed to submit rating");
        return;
      }
      setSaved(rating);
      refreshPage(router);
    });
  };

  const shareStars = current?.stars ?? selected;
  const starString = "★".repeat(Math.floor(shareStars)) + (shareStars % 1 ? "½" : "") + "☆".repeat(5 - Math.ceil(shareStars));
  const spec: ShareSpec = {
    target: { kind: "content", contentType: "episode", contentId: episodeId, title: episodeTitle, url: shareUrl },
    surface: "episode_rating",
    url: shareUrl,
    text: `I rated "${episodeTitle}" ${starString} on dLogos`,
  };

  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-gray-900 dark:text-white">{hasRating ? "Your rating" : "Rate this episode"}</p>

      <div className="flex gap-1" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map((star) => {
          const fill = displayStars >= star ? "full" : displayStars >= star - 0.5 ? "half" : "none";
          return (
            <span key={star} data-filled={fill} className="relative inline-block p-0.5 transition-transform hover:scale-110">
              <Star
                className={`w-7 h-7 ${fill === "none" ? "text-gray-300 dark:text-gray-600" : "text-dld-goldInk/40"}`}
                strokeWidth={1.5}
              />
              {fill !== "none" && (
                <span className={`pointer-events-none absolute inset-0 p-0.5 overflow-hidden ${fill === "half" ? "w-[58%]" : ""}`}>
                  <Star className="w-7 h-7 text-dld-goldInk fill-current" strokeWidth={1.5} />
                </span>
              )}
              <button
                type="button"
                aria-label={`${star - 0.5} stars`}
                onClick={() => onStar(star - 0.5)}
                onMouseEnter={() => setHovered(star - 0.5)}
                className="absolute inset-y-0 left-0 w-1/2"
              />
              <button
                type="button"
                aria-label={`${star} star${star > 1 ? "s" : ""} — ${STAR_LABELS[star - 1]}`}
                onClick={() => onStar(star)}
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
          <p className="text-sm font-medium text-gray-900 dark:text-white">Thanks — your rating is in.</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              {...share("x", spec)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-black text-white text-sm font-medium hover:bg-gray-900 transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="white" aria-hidden>
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              Share your rating
            </button>
            <button
              type="button"
              {...share("copy_link", spec)}
              className="group inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-dld-white/10 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-dld-violet/40 transition-colors"
            >
              <span className="group-data-[copied=true]:hidden">Copy episode link</span>
              <span className="hidden group-data-[copied=true]:inline">Copied!</span>
            </button>
          </div>
        </>
      ) : (
        <>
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
              type="button"
              onClick={submit}
              disabled={pending}
              className="w-full px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium hover:bg-dld-violet/90 disabled:opacity-60 disabled:cursor-wait transition-colors gradient-btn"
            >
              {pending ? "Submitting…" : hasRating ? "Update rating" : "Submit rating"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
