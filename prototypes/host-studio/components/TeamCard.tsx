"use client";

import React, { useState } from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import type { StudioState } from "./useStudio";

interface TeamCardProps {
  studio: StudioState;
  /** Chromeless variant for the onboarding step, which supplies its own frame. */
  bare?: boolean;
}

/**
 * The roster, rendered identically in the onboarding wizard and the Grow tab —
 * one component over one piece of state, so an invite sent during onboarding is
 * already there when the producer opens the studio.
 */
export function TeamCard({ studio, bare = false }: TeamCardProps) {
  const [email, setEmail] = useState("");

  const submit = () => {
    if (studio.inviteTeamMember(email)) setEmail("");
  };

  const body = (
    <>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {studio.team.map((m) => (
          <li key={m.id} data-team-member={m.id} className="flex items-center gap-3 py-2.5">
            <HexagonVoterAvatar src={null} alt={m.name} initials={initialsOf(m.name)} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-gray-900 dark:text-white">{m.name}</div>
              <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">{m.email}</div>
            </div>
            <span
              className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                m.pending
                  ? "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                  : "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300"
              }`}
            >
              {m.pending ? "Invited" : m.role}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4 dark:border-white/5">
        <label className="sr-only" htmlFor="team-invite-email">
          Teammate email
        </label>
        <input
          id="team-invite-email"
          data-team-invite
          type="email"
          placeholder="producer@yourshow.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
        />
        <Button variant="secondary" size="sm" data-team-invite-submit onClick={submit}>
          Send invite
        </Button>
      </div>
    </>
  );

  if (bare) {
    // `relative` contains the .sr-only label, which is position:absolute with
    // no offsets and would otherwise anchor to the document (see PageTab.tsx).
    return <div className="relative">{body}</div>;
  }

  return (
    <section className="relative rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
      <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">Your team</h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Producers run this day to day. Give them their own login rather than sharing yours.
      </p>
      <div className="mt-4">{body}</div>
    </section>
  );
}
