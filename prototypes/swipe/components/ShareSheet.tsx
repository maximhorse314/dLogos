"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AtSign, Check, Link2, Plus } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { useShare } from "@/hooks/useShare";
import { getUserInfo } from "@/utils/userStorage";
import { ShareDeck } from "@/prototypes/spin/components/ShareDeck";
import { SOCIALS } from "@/prototypes/spin/components/SharePanel";
import { revealPresets } from "@/prototypes/spin/components/RevealShareSheet";
import { composeShareMessage, currentOrigin, isTagged, sharePresets, shareUrl, tagsFor, toggleTag } from "@/prototypes/spin/components/flowCopy";
import { useSpinShareDeck, type DeckCard } from "@/prototypes/spin/components/useSpinShareCard";
import { useSpinCardLink } from "@/prototypes/spin/components/useSpinCardLink";
import { CatalystTagChips, CatalystTagHint, useSpinCatalysts } from "@/prototypes/spin/components/SpinCatalystTags";
import { Sheet, SheetBody } from "./Sheet";
import { toLanding } from "./swipeLogic";
import s from "./swipe.module.css";
import type { SwipeRoom } from "./types";

export interface ShareRequest {
  room: SwipeRoom;
  /** The fan's vote on it, when they cast one: the posts then speak as someone in the count. */
  voted: { count: number; comment: string } | null;
}

/** How the fan's own words are signed on their card: first name, else username. */
function commenterName(): string | undefined {
  const u = getUserInfo();
  return u?.first_name?.trim() || u?.username?.trim() || undefined;
}

/**
 * Share a nomination with Spin's cards: the same deck (the production canvas
 * renderer, the admin gallery's families behind their availability rules), the
 * same written posts and tags, the same link that carries the picked card as
 * the page's preview (`useSpinCardLink`). Every send goes through `useShare`,
 * as the nomination's own `guest` target.
 */
export function ShareSheet({
  request,
  onClose,
  surface = "swipe",
}: {
  request: ShareRequest | null;
  onClose: () => void;
  /** Where the deck is: "swipe", or the page a deck is embedded in, prefixed onto the share's surface. */
  surface?: string;
}) {
  return (
    <Sheet
      open={Boolean(request)}
      onClose={onClose}
      wide
      title={request?.voted ? "Share your vote" : "Share this nomination"}
      sub={request?.voted ? "A post moves it further than a vote. Pick a card and a line." : "Pick a card and a line. The link opens the nomination."}
      name="share"
    >
      {request && <ShareBody key={request.room.id} request={request} surface={surface} />}
    </Sheet>
  );
}

function ShareBody({ request, surface }: { request: ShareRequest; surface: string }) {
  const { room, voted } = request;
  const landing = useMemo(() => toLanding(room), [room]);
  const votes = voted ? voted.count : room.votes;
  const deck = useSpinShareDeck({ landing, votes, comment: voted?.comment, commenter: voted?.comment ? commenterName() : undefined });
  const presets = useMemo(
    () => (voted ? sharePresets(landing, voted.count, null, voted.comment) : revealPresets(landing)),
    [landing, voted]
  );
  const tags = useMemo(() => tagsFor(landing), [landing]);
  // Every Swipe room is a real nomination.
  const { catalysts, researching } = useSpinCatalysts(landing, true);
  const [presetKey, setPresetKey] = useState(presets[0].key);
  const [message, setMessage] = useState(() => composeShareMessage(presets[0].body, []));
  const box = useRef<HTMLTextAreaElement | null>(null);
  // The box grows with what is in it, so the tags and the footer are never scrolled out of sight inside it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 220)}px`;
  }, [message]);

  const [shown, setShown] = useState<DeckCard | null>(null);
  const url = useSpinCardLink({ landing, card: shown, baseUrl: shareUrl(landing, currentOrigin()), live: true });
  const loaded = useMemo(() => new Set([landing.speaker.imageUrl, landing.show.imageUrl]), [landing]);
  const title = `${room.guest} on ${room.show}`;

  const { share, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: room.podcastId,
      podcastSlug: room.podcastSlug,
      nomineeSlug: room.nomineeSlug,
      nomineeXHandle: room.xHandle || undefined,
      nomineeProfileId: room.nomineeProfileId ?? undefined,
      nomineeName: room.guest,
      podcastName: room.show,
      voteCount: votes,
    },
    surface: `${surface === "swipe" ? "" : `${surface}_`}${voted ? "swipe_share" : "swipe_preview"}`,
    url,
    text: message.trim(),
    title,
  });

  return (
    <SheetBody>
      <div className="pt-3">
        <ShareDeck cards={deck} landing={landing} loaded={loaded} maxHeightDvh={26} onPicked={setShown} />
      </div>

      <div className={s.presets} role="group" aria-label="Pick a line">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            className={s.preset}
            aria-pressed={p.key === presetKey}
            onClick={() => {
              setPresetKey(p.key);
              // A new line keeps whoever they tagged, catalysts included.
              setMessage((m) => composeShareMessage(p.body, [...tags.map((t) => t.handle), ...catalysts.map((c) => c.handle)].filter((h) => isTagged(m, h))));
            }}
            data-swipe-preset={p.key}
          >
            {p.label}
          </button>
        ))}
      </div>
      <textarea
        ref={box}
        className={`${s.textarea} ${s.message}`}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={3}
        maxLength={280}
        aria-label="Your post"
        data-swipe-message
      />
      {(tags.length > 0 || catalysts.length > 0 || researching) && (
        <div className={s.tags}>
          <span className={s.tagsLabel}>Tag</span>
          {tags.map((t) => {
            const on = isTagged(message, t.handle);
            return (
              <button
                key={t.handle}
                type="button"
                className={s.tag}
                aria-pressed={on}
                aria-label={`${on ? "Remove" : "Tag"} ${t.label}`}
                onClick={() => setMessage((m) => toggleTag(m, t.handle))}
                data-swipe-tag={t.handle}
              >
                {on ? <Check className="h-3 w-3" aria-hidden /> : <Plus className="h-3 w-3" aria-hidden />}@{t.handle}
              </button>
            );
          })}
          <CatalystTagChips
            catalysts={catalysts}
            researching={researching}
            message={message}
            onMessage={setMessage}
            chipClassName={() => s.tag}
            ghostClassName={s.tagGhost}
          />
        </div>
      )}
      <CatalystTagHint show={catalysts.length > 0 || researching} className={s.tagsHint} />

      <button type="button" className={s.xButton} onClick={() => void share("x")} data-swipe-share-x>
        <Icon variant="x" className="h-4 w-4 [&_path]:fill-current" />
        Post on X
      </button>
      <div className={s.socials}>
        {SOCIALS.map((social) => (
          <button key={social.platform} type="button" className={s.social} onClick={() => void share(social.platform)} aria-label={`Share on ${social.label}`} data-swipe-social={social.platform}>
            {social.icon ? <Icon variant={social.icon} className="h-[18px] w-[18px] [&_path]:fill-current" /> : <AtSign className="h-[18px] w-[18px]" aria-hidden />}
          </button>
        ))}
        <button type="button" className={s.social} onClick={() => void share("copy_link")} aria-label={copied ? "Link copied" : "Copy link"} data-swipe-social="copy_link">
          {copied ? <Check className="h-[18px] w-[18px] text-[var(--ok)]" aria-hidden /> : <Link2 className="h-[18px] w-[18px]" aria-hidden />}
        </button>
      </div>
    </SheetBody>
  );
}
