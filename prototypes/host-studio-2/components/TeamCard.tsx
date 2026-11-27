"use client";

import React, { useEffect, useState } from "react";
import { Check, Settings2 } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import { defaultAreasForRole, PERMISSION_GROUPS, permissionGroupLabels } from "./studioLogic";
import { STUDIO_TAB_LABELS } from "./types";
import type { TeamRole } from "./types";
import type { StudioState } from "./useStudio";

interface TeamCardProps {
  studio: StudioState;
  /** Chromeless variant for the onboarding step, which supplies its own frame. */
  bare?: boolean;
}

const ROLES: TeamRole[] = ["Owner", "Producer", "Editor"];

/**
 * The roster, rendered identically in the onboarding wizard and the Grow tab —
 * one component over one piece of state, so an invite sent during onboarding is
 * already there when the producer opens the studio.
 *
 * Each member carries their own access, edited in a modal rather than inline:
 * changing what someone can reach is a decision, and a row of toggles in a list
 * invites it to be made by accident.
 */
export function TeamCard({ studio, bare = false }: TeamCardProps) {
  const [email, setEmail] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const member = studio.team.find((m) => m.id === openId) ?? null;
  const stored = openId ? studio.accessFor(openId) : null;

  // Draft state, so closing without saving changes nothing. Re-seeded whenever
  // a different member is opened.
  const [role, setRole] = useState<TeamRole>("Editor");
  const [areas, setAreas] = useState<string[]>([]);
  useEffect(() => {
    if (!stored) return;
    setRole(stored.role);
    setAreas(stored.areas);
    // Keyed on the member, not on `stored`: accessFor returns a fresh object
    // each render, which would re-seed the draft on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const submit = () => {
    if (studio.inviteTeamMember(email)) setEmail("");
  };

  /**
   * Picking a role REPLACES the areas with that role's defaults. A role that
   * left the previous role's toggles standing would be a label with no
   * meaning; the toggles underneath are still free to diverge afterwards.
   */
  const pickRole = (r: TeamRole) => {
    setRole(r);
    setAreas(defaultAreasForRole(r));
  };

  const toggleArea = (id: string) =>
    setAreas((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));

  const save = () => {
    if (!member) return;
    studio.setMemberAccess(member.id, member.name, { role, areas });
    setOpenId(null);
  };

  const body = (
    <>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {studio.team.map((m) => {
          const access = studio.accessFor(m.id);
          return (
            <li key={m.id} data-team-member={m.id} className="flex items-center gap-3 py-2.5">
              <HexagonVoterAvatar src={null} alt={m.name} initials={initialsOf(m.name)} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-gray-900 dark:text-white">{m.name}</div>
                <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">{m.email}</div>
                <div
                  data-team-areas={m.id}
                  className="truncate text-[11px] text-gray-500 dark:text-gray-400"
                >
                  {access.areas.length === PERMISSION_GROUPS.length
                    ? "Every area"
                    : access.areas.length === 0
                      ? "No areas yet"
                      : permissionGroupLabels(access.areas).join(", ")}
                </div>
              </div>
              <span
                data-team-role={m.id}
                className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  m.pending
                    ? "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                    : "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300"
                }`}
              >
                {m.pending ? "Invited" : access.role}
              </span>
              <button
                type="button"
                title={`Access for ${m.name}`}
                aria-label={`Access for ${m.name}`}
                data-team-permissions={m.id}
                onClick={() => setOpenId(m.id)}
                className="-m-1 flex-shrink-0 rounded p-1 text-gray-400 transition-colors hover:text-dld-violet"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            </li>
          );
        })}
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

      <V3ResponsiveModal
        isOpen={!!member}
        onClose={() => setOpenId(null)}
        title={member ? `Access for ${member.name}` : ""}
        maxWidth="max-w-lg"
      >
        {member && (
          <div data-permissions-modal={member.id} className="space-y-6 px-6 pb-8">
            <section>
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Role</div>
              <div className="mt-2 flex flex-wrap gap-1" role="tablist" aria-label="Role">
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={r === role}
                    data-permission-role={r}
                    onClick={() => pickRole(r)}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      r === role
                        ? "bg-dld-violet text-white"
                        : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
                A role sets the starting areas. Change them below and the role keeps its name.
              </p>
            </section>

            <section>
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Areas</div>
              <ul className="mt-2 space-y-2">
                {PERMISSION_GROUPS.map((g) => {
                  const on = areas.includes(g.id);
                  return (
                    <li key={g.id}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        data-permission-area={g.id}
                        onClick={() => toggleArea(g.id)}
                        className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                          on
                            ? "border-transparent ring-2 ring-dld-violet"
                            : "border-gray-200 dark:border-white/10"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-colors ${
                            on ? "border-dld-violet bg-dld-violet text-white" : "border-gray-300 dark:border-gray-600"
                          }`}
                        >
                          {on && <Check className="h-3 w-3" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-gray-900 dark:text-white">{g.label}</span>
                          {/* Named, so a toggle is never abstract. */}
                          <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                            {g.tabs.map((t) => STUDIO_TAB_LABELS[t]).join(", ")}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" data-permissions-save onClick={save}>
                Save access
              </Button>
              <span className="text-[11px] text-gray-400 dark:text-gray-500">
                Illustrative: nothing is enforced in this prototype.
              </span>
            </div>
          </div>
        )}
      </V3ResponsiveModal>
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
        Producers run this day to day. Give them their own login rather than sharing yours, and only the areas
        they work in.
      </p>
      <div className="mt-4">{body}</div>
    </section>
  );
}
