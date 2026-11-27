"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import { useOnce } from "../useOnce";

/* Every overlay is downloaded the first time it is asked for (page.md §7: only the main actions load with the page). */
const none = () => null;
const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog), { ssr: false, loading: none });
const DetailSheet = dynamic(() => import("./DetailSheet").then((m) => m.DetailSheet), { ssr: false, loading: none });
const FilterSheet = dynamic(() => import("./FilterSheet").then((m) => m.FilterSheet), { ssr: false, loading: none });
const MilestoneMoment = dynamic(() => import("./MilestoneMoment").then((m) => m.MilestoneMoment), { ssr: false, loading: none });
const ShareSheet = dynamic(() => import("./ShareSheet").then((m) => m.ShareSheet), { ssr: false, loading: none });
const WhySheet = dynamic(() => import("./WhySheet").then((m) => m.WhySheet), { ssr: false, loading: none });
import s from "./swipe.module.css";
import type { SwipeController } from "./useSwipeController";

/**
 * Everything that opens over the deck, whichever layout the deck is in: the
 * room, say why, sharing, the filter, the milestone moment, sign-in and the
 * toast. The sheets portal to the `SheetPortal` element the layout provides.
 */
export function SwipeOverlays({ ctl }: { ctl: SwipeController }) {
  const { deck, voting } = ctl;
  const detail = useOnce(Boolean(ctl.detail.room));
  const why = useOnce(Boolean(ctl.why.room));
  const share = useOnce(Boolean(ctl.share));
  const filter = useOnce(ctl.filterOpen);
  const moment = useOnce(Boolean(ctl.moment));
  return (
    <>
      {detail && <DetailSheet
        room={ctl.detail.room}
        vote={ctl.detail.vote}
        onTop={ctl.detail.onTop}
        onClose={ctl.detail.close}
        onSkip={() => {
          ctl.detail.close();
          setTimeout(ctl.skip, 120);
        }}
        onVote={() => {
          ctl.detail.close();
          setTimeout(ctl.vote, 120);
        }}
      />}
      {why && <WhySheet room={ctl.why.room} onCancel={ctl.why.cancel} onSend={ctl.why.send} />}
      {share && <ShareSheet request={ctl.share} onClose={ctl.closeShare} surface={ctl.surface} />}
      {filter && <FilterSheet open={ctl.filterOpen} rooms={deck.rooms} filter={deck.filter} onPick={ctl.pickFilter} onClose={() => ctl.setFilterOpen(false)} />}
      {moment && <MilestoneMoment
        moment={ctl.moment}
        onClose={ctl.closeMoment}
        onShare={() => {
          if (!ctl.moment) return;
          const room = ctl.moment.room;
          ctl.closeMoment();
          ctl.openShare(room, "milestone");
        }}
      />}

      {/*
       * Sign-in, at the first vote and only without an identity. Once in, the vote carries on; closing it takes the
       * vote back. X and Google leave the page, so the room is written down first and counted on the way back.
       */}
      {ctl.auth.open && (
        <SignInDialog
          title="Sign in to count your vote"
          description="One step, then every vote you swipe counts."
          onBeforeOAuthRedirect={voting.onBeforeOAuthRedirect}
          onOAuthRedirectFailed={voting.onOAuthRedirectFailed}
          onClose={() => {
            const takenBack = voting.onAuthOpenChange(false);
            if (takenBack) {
              deck.rewind();
              ctl.pill.clearIf(takenBack);
            }
          }}
          onSignedIn={() => {
            /* useSwipeVoting watches for the identity itself and carries the vote on. */
          }}
        />
      )}

      <AnimatePresence>
        {ctl.toast && (
          <motion.div
            key={ctl.toast.id}
            className={s.toast}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            role="status"
            aria-live="polite"
            data-swipe-toast
          >
            {ctl.toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
