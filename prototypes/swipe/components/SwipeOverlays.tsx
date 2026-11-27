"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { DetailSheet } from "./DetailSheet";
import { FilterSheet } from "./FilterSheet";
import { MilestoneMoment } from "./MilestoneMoment";
import { ShareSheet } from "./ShareSheet";
import { WhySheet } from "./WhySheet";
import s from "./swipe.module.css";
import type { SwipeController } from "./useSwipeController";

/**
 * Everything that opens over the deck, whichever layout the deck is in: the
 * room, say why, sharing, the filter, the milestone moment, sign-in and the
 * toast. The sheets portal to the `SheetPortal` element the layout provides.
 */
export function SwipeOverlays({ ctl }: { ctl: SwipeController }) {
  const { deck, voting } = ctl;
  return (
    <>
      <DetailSheet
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
      />
      <WhySheet room={ctl.why.room} onCancel={ctl.why.cancel} onSend={ctl.why.send} />
      <ShareSheet request={ctl.share} onClose={ctl.closeShare} surface={ctl.surface} />
      <FilterSheet open={ctl.filterOpen} rooms={deck.rooms} filter={deck.filter} onPick={ctl.pickFilter} onClose={() => ctl.setFilterOpen(false)} />
      <MilestoneMoment
        moment={ctl.moment}
        onClose={ctl.closeMoment}
        onShare={() => {
          if (!ctl.moment) return;
          const room = ctl.moment.room;
          ctl.closeMoment();
          ctl.openShare(room, "milestone");
        }}
      />

      {/*
       * Sign-in, at the first vote and only without an identity. Once in, the vote carries on; closing it takes the
       * vote back. X and Google leave the page, so the room is written down first and counted on the way back.
       */}
      <AuthenticationDialog
        open={ctl.auth.open}
        title="Sign in to count your vote"
        description="One step, then every vote you swipe counts."
        allowEditEmail
        selectedSpeaker={ctl.auth.target?.speaker ?? null}
        selectedPodcast={ctl.auth.target?.podcast ?? null}
        onBeforeOAuthRedirect={voting.onBeforeOAuthRedirect}
        onOAuthRedirectFailed={voting.onOAuthRedirectFailed}
        onOpenChange={(open) => {
          const takenBack = voting.onAuthOpenChange(open);
          if (takenBack) {
            deck.rewind();
            ctl.pill.clearIf(takenBack);
          }
        }}
        onComplete={() => {
          /* useSwipeVoting watches for the identity itself and carries the vote on. */
        }}
      />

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
