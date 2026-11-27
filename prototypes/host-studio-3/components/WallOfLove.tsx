"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Link2, Send, Share2, Video } from "lucide-react";
import { toast } from "sonner";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { V3ResponsiveModal } from "@/components/v3";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { X as XMark } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import type { VideoAskRow, WallPlatform, WallPost } from "./types";
import type { StudioState } from "./useStudio";

interface WallOfLoveProps {
  studio: StudioState;
}

/**
 * The three platforms the wall reads from, as their own marks. The icon atoms
 * paint themselves with a hardcoded gold gradient set as a presentation
 * attribute; a class selector outranks a presentation attribute, so
 * `[&_path]:fill-current` re-inks them without forking the atom.
 */
const PLATFORM_MARK: Record<WallPlatform, React.ComponentType<{ className?: string }>> = {
  X: XMark,
  Instagram,
  YouTube,
};

/** What the perk column means, so a status is never a bare word. */
const PERK_LABEL: Record<VideoAskRow["perk"], string> = {
  "not earned": "Not earned yet",
  owed: "You owe them",
  sent: "Sent",
};

const PERK_CHIP: Record<VideoAskRow["perk"], string> = {
  "not earned": "bg-gray-500/10 text-gray-600 dark:bg-white/10 dark:text-gray-300",
  owed: "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
  sent: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
};

/**
 * What people say about the show in public, in one place, with the two moves
 * that matter: reshare it, or answer the person.
 *
 * Both are real flows rather than a toast that claims something happened. Share
 * offers the ways a post actually travels; Respond opens a draft in the host's
 * voice that they can edit before it goes.
 */
export function WallOfLove({ studio }: WallOfLoveProps) {
  const posts = studio.data.wallPosts;

  const [sharing, setSharing] = useState<WallPost | null>(null);
  const [responding, setResponding] = useState<WallPost | null>(null);
  const [tracking, setTracking] = useState(false);
  const [reply, setReply] = useState("");
  const [posted, setPosted] = useState<string[]>([]);

  // Seed the composer from the drafted reply whenever a different post opens.
  useEffect(() => {
    if (responding) setReply(responding.suggestedReply);
  }, [responding]);

  const askUrl = `https://dlogos.xyz/podcasts/${studio.data.podcast.slug}`;
  const quote = (p: WallPost) => `"${p.text}"\n\n— ${p.author} (${p.handle}) on ${p.platform}`;

  const videoAsks = studio.data.videoAsks;
  const delivered = videoAsks.filter((v) => v.delivered).length;
  const owed = videoAsks.filter((v) => v.perk === "owed").length;

  return (
    <section className="space-y-4">
      <div>
        <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Wall of love</span>
        <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
          What they said in public
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Public posts about the show. Reshare one, or answer the person who wrote it.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((p) => {
          const Mark = PLATFORM_MARK[p.platform];
          const done = posted.includes(p.id);
          return (
            <div
              key={p.id}
              data-wall-post={p.id}
              data-wall-platform={p.platform}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="flex items-start gap-2.5">
                <HexagonVoterAvatar src={null} alt={p.author} initials={initialsOf(p.author)} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-gray-900 dark:text-white">{p.author}</span>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                  </div>
                  <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">
                    {p.handle} · {p.dateLabel}
                  </div>
                </div>
                {/* Top-right, and the platform's own mark: which network a post
                    came from changes how you answer it, so it is identity
                    rather than a word buried in a metadata line. */}
                <span
                  title={p.platform}
                  aria-label={p.platform}
                  data-wall-mark={p.id}
                  className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded text-gray-400 [&_path]:fill-current"
                >
                  <Mark className="h-3.5 w-auto" />
                </span>
              </div>

              <p className="mt-3 flex-1 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{p.text}</p>

              <div className="mt-4 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  data-wall-share={p.id}
                  onClick={() => setSharing(p)}
                >
                  <Share2 className="mr-1.5 h-3.5 w-3.5" /> Share
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  data-wall-respond={p.id}
                  onClick={() => setResponding(p)}
                >
                  {done ? (
                    <>
                      <Check className="mr-1.5 h-3.5 w-3.5" /> Replied
                    </>
                  ) : (
                    "Respond"
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Video ask nudge */}
      <div
        data-video-ask
        className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
      >
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
            <Video className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
              Ask your fans for video
            </h4>
            <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              A written comment is easy to scroll past. A 30 second video from a listener is not. Ask your top
              100 fans, and give the first five who record one something only you can give.
            </p>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              <span className="tabular-nums font-semibold text-gray-900 dark:text-white">{delivered}</span> of{" "}
              <span className="tabular-nums">{videoAsks.length}</span> asked have recorded one.{" "}
              {owed > 0 ? (
                <span className="text-amber-700 dark:text-amber-300">
                  <span className="tabular-nums">{owed}</span> perks still owed.
                </span>
              ) : (
                "Every perk is sent."
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" data-video-ask-track onClick={() => setTracking(true)}>
              Track the ask
            </Button>
            <Button
              size="sm"
              data-video-ask-cta
              onClick={() =>
                toast.success("Video ask drafted", {
                  description: "Prototype: goes to your top 100 fans, first five get the perk.",
                })
              }
            >
              Draft the ask
            </Button>
          </div>
        </div>
      </div>

      {/* Share: the ways a post actually travels */}
      <V3ResponsiveModal
        isOpen={!!sharing}
        onClose={() => setSharing(null)}
        title="Share this post"
        maxWidth="max-w-lg"
      >
        {sharing && (
          <div data-wall-share-modal={sharing.id} className="space-y-5 px-6 pb-8">
            <div className="rounded-lg border border-gray-200 p-3.5 dark:border-white/10">
              <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                {sharing.author} · {sharing.handle} · {sharing.platform}
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{sharing.text}</p>
            </div>

            <ul className="space-y-2">
              <li>
                <button
                  type="button"
                  data-wall-share-option="quote"
                  onClick={() => void copyText(quote(sharing), "Quote copied", "Paste it into a post and credit them.")}
                  className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10"
                >
                  <Copy className="h-4 w-4 flex-shrink-0 text-gray-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">
                      Copy as a quote
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Their words with their name on them, ready to paste.
                    </span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-wall-share-option="link"
                  onClick={() => void copyText(askUrl, "Page link copied", "Send people somewhere they can act.")}
                  className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10"
                >
                  <Link2 className="h-4 w-4 flex-shrink-0 text-gray-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">
                      Copy your page link
                    </span>
                    <span className="font-mono block truncate text-xs text-gray-500 dark:text-gray-400">
                      {askUrl}
                    </span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-wall-share-option="repost"
                  onClick={() => {
                    toast.success(`Queued to repost on ${sharing.platform}`, {
                      description: "Prototype: connect the account under Integrations to post for real.",
                    });
                    setSharing(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10"
                >
                  <Share2 className="h-4 w-4 flex-shrink-0 text-gray-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 dark:text-white">
                      Repost from the show account
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Straight to {sharing.platform}, where they posted it.
                    </span>
                  </span>
                </button>
              </li>
            </ul>

            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              Copying is real. Reposting is simulated: no account is connected in this prototype.
            </p>
          </div>
        )}
      </V3ResponsiveModal>

      {/* Respond: a draft in the host's voice, editable before it goes */}
      <V3ResponsiveModal
        isOpen={!!responding}
        onClose={() => setResponding(null)}
        title={responding ? `Reply to ${responding.author}` : ""}
        maxWidth="max-w-lg"
      >
        {responding && (
          <div data-wall-respond-modal={responding.id} className="relative space-y-5 px-6 pb-8">
            <div className="rounded-lg border border-gray-200 p-3.5 dark:border-white/10">
              <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                {responding.handle} · {responding.platform} · {responding.dateLabel}
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
                {responding.text}
              </p>
            </div>

            <div>
              <label
                className="block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400"
                htmlFor="wall-reply"
              >
                Your reply
              </label>
              <textarea
                id="wall-reply"
                data-wall-reply
                rows={4}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                className="mt-2 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm leading-relaxed text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
              />
              <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                Drafted in your voice from what they said. Edit it before it goes out.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                data-wall-reply-send
                onClick={() => {
                  setPosted((prev) => (prev.includes(responding.id) ? prev : [...prev, responding.id]));
                  setResponding(null);
                  toast.success(`Reply queued to ${responding.author}`, {
                    description: `Prototype: it would post to ${responding.platform} from the show account.`,
                  });
                }}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" /> Post reply
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-wall-reply-copy
                onClick={() => void copyText(reply, "Reply copied", "Paste it wherever you answer people.")}
              >
                Copy instead
              </Button>
            </div>
          </div>
        )}
      </V3ResponsiveModal>

      {/* Track the ask: who was asked, who delivered, what they are owed */}
      <V3ResponsiveModal
        isOpen={tracking}
        onClose={() => setTracking(false)}
        title="The video ask"
        maxWidth="max-w-2xl"
      >
        <div data-video-ask-modal className="px-6 pb-8">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            The ask went to your top 100 fans. These are the ones it is still open on, and what each of them is
            owed.
          </p>
          <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/5">
            {videoAsks.map((v) => (
              <li key={v.id} data-video-ask-row={v.id} className="flex flex-wrap items-center gap-3 py-3">
                <HexagonVoterAvatar src={null} alt={v.name} initials={initialsOf(v.name)} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-gray-900 dark:text-white">{v.name}</span>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                  </div>
                  <div className="font-mono text-[11px] text-gray-400 dark:text-gray-500">
                    Asked {v.askedOn}
                    {v.delivered ? ` · recorded ${v.deliveredOn}` : " · nothing yet"}
                  </div>
                </div>
                <span
                  data-video-ask-delivered={v.id}
                  className={`flex-shrink-0 text-xs ${
                    v.delivered
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {v.delivered ? "Delivered" : "Waiting"}
                </span>
                <span
                  data-video-ask-perk={v.id}
                  className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${PERK_CHIP[v.perk]}`}
                >
                  {PERK_LABEL[v.perk]}
                </span>
                {v.perk === "owed" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-shrink-0"
                    data-video-ask-send-perk={v.id}
                    onClick={() =>
                      toast.success(`Perk queued for ${v.name}`, {
                        description: "Prototype: the real studio opens the message with the perk attached.",
                      })
                    }
                  >
                    Send the perk
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11px] text-gray-400 dark:text-gray-500">
            Illustrative. The names are real rows in your fan list; the dates and perk states are invented.
          </p>
        </div>
      </V3ResponsiveModal>
    </section>
  );
}
