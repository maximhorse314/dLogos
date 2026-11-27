// components/admin/hub/sections/CatalystsSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { hubRejectMessage } from "../logic";
import { useHubFlowGuard } from "../HubFlowGuardContext";
import { useHubCatalystMutation, useHubCatalysts } from "../useHubQueries";
import { HubRead } from "../HubRead";
import { copyText } from "@/utils/clipboard";
import type { HubCatalyst, HubCatalystInvite } from "../types";

const C = HUB_COPY.catalysts;

function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Catalysts: the people who asked for this conversation in public, and outreach's way to
 * reach them (docs/architecture/catalyst-claim.md).
 *
 * Paste the link to someone's post on X. The route reads it, makes or finds their profile
 * (with their X photo), gives them a rally code and answers with the invite link and a
 * reply to post under their post. When they champion it with X, they show under
 * "Championed by" on the nomination page; ops can also mark it by hand when someone says
 * yes somewhere we cannot check, or take it back, or remove the row.
 *
 * Nomination entities, dLogos admins only (access.ts): every call goes through
 * `/api/v2/admin/catalysts`, which is `requireAdmin`. Each write reports through a toast:
 * the route's own sentence when it wrote one, ours otherwise. A change marks the hub to
 * reload the page on close, so Championed by shows it (the page renders per request).
 */
export function CatalystsSection() {
  const catalysts = useHubCatalysts();
  const mutation = useHubCatalystMutation();
  const { reportSaved } = useHubFlowGuard();
  const [postUrl, setPostUrl] = useState("");
  const [handle, setHandle] = useState("");
  const [invite, setInvite] = useState<HubCatalystInvite | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const post = postUrl.trim();
  const bareHandle = handle.trim();
  const busy = mutation.isPending;

  async function copy(text: string) {
    if (await copyText(text)) toast.success(C.copied);
    else toast.error(HUB_COPY.actionFailed);
  }

  function onInvite(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    if (!post && !bareHandle) {
      toast.error(C.needInput);
      return;
    }
    mutation.mutate(
      { kind: "invite", input: post ? { postUrl: post } : { handle: bareHandle } },
      {
        onSuccess: ({ invite: made }) => {
          if (!made) return;
          setInvite(made);
          setPostUrl("");
          setHandle("");
          reportSaved("catalysts");
          const who = made.person.handle ?? made.person.name;
          // Captured on the server (inviteCatalystAction, `catalyst_v1:invite_created`, from "hub").
          toast.success(made.newInvite ? C.invited(who) : C.reinvited(who));
        },
        onError: (err) => toast.error(hubRejectMessage(err, HUB_COPY.actionFailed)),
      },
    );
  }

  function onChampion(row: HubCatalyst, champion: boolean) {
    mutation.mutate(
      { kind: "champion", catalystId: row.catalystId, champion },
      {
        onSuccess: ({ message }) => {
          reportSaved("catalysts");
          toast.success(message ?? (champion ? C.marked : C.unmarked));
        },
        onError: (err) => toast.error(hubRejectMessage(err, HUB_COPY.actionFailed)),
      },
    );
  }

  function onRemove(row: HubCatalyst) {
    setConfirming(null);
    mutation.mutate(
      { kind: "remove", catalystId: row.catalystId },
      {
        onSuccess: ({ message }) => {
          reportSaved("catalysts");
          if (invite?.catalystId === row.catalystId) setInvite(null);
          toast.success(message ?? C.removed);
        },
        onError: (err) => toast.error(hubRejectMessage(err, HUB_COPY.actionFailed)),
      },
    );
  }

  return (
    <section className={h.section} aria-labelledby="hub-catalysts-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-catalysts-title" className={e.sectionTitle}>
          {C.title}
        </h3>
      </div>
      <p className={h.sectionHint}>{C.hint}</p>

      <form className="flex flex-col gap-2" onSubmit={onInvite}>
        <label className="text-xs font-medium text-muted-foreground" htmlFor="hub-catalyst-post">
          {C.postLabel}
        </label>
        <Input
          id="hub-catalyst-post"
          type="url"
          inputMode="url"
          placeholder={C.postPlaceholder}
          value={postUrl}
          onChange={(ev) => setPostUrl(ev.target.value)}
          autoComplete="off"
          disabled={busy}
        />
        <label className="mt-1 text-xs font-medium text-muted-foreground" htmlFor="hub-catalyst-handle">
          {C.handleLabel}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="hub-catalyst-handle"
            placeholder={C.handlePlaceholder}
            value={handle}
            onChange={(ev) => setHandle(ev.target.value)}
            autoComplete="off"
            disabled={busy || !!post}
          />
          <Button type="submit" size="sm" className="h-9 shrink-0" disabled={busy || (!post && !bareHandle)}>
            {busy && mutation.variables?.kind === "invite"
              ? mutation.variables.input.postUrl
                ? C.inviting
                : C.lookingUp
              : C.invite}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{C.handleHint}</p>
      </form>

      {invite && (
        <div className="mt-4 rounded-md border border-border p-3" data-testid="hub-catalyst-invite">
          <p className="text-sm font-medium">{C.replyTitle}</p>
          <p className="mt-2 whitespace-pre-wrap rounded bg-muted px-3 py-2 text-sm" data-testid="hub-catalyst-reply">
            {invite.replyDraft}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void copy(invite.replyDraft)}>
              {C.copyReply}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void copy(invite.inviteUrl)}>
              {C.copyLink}
            </Button>
          </div>
        </div>
      )}

      <h4 className="mt-6 text-sm font-semibold">{C.listTitle}</h4>
      <HubRead read={catalysts}>{(catalystsData) => (<>
        {catalystsData.length === 0 && <div className={e.empty}>{C.empty}</div>}
        {catalystsData.length > 0 && (
          <ul className="mt-2 flex flex-col divide-y divide-border rounded-md border border-border">
            {catalystsData.map((row) => {
              const who = row.person.handle ?? row.person.name;
              return (
                <li key={row.catalystId} className="flex flex-col gap-2 px-3 py-3" data-testid="hub-catalyst">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {row.person.name}
                        {row.person.handle && <span className="ml-1 text-muted-foreground">{row.person.handle}</span>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.champion
                          ? `${C.championing}${row.claimSource === "x" ? `, ${C.viaX}` : row.claimSource === "admin" ? `, ${C.viaAdmin}` : ""}`
                          : row.invitedAt
                            ? C.invitedOn(shortDate(row.invitedAt))
                            : ""}
                        {row.refCode ? ` · ${C.brought(row.broughtCount)}` : ""}
                      </p>
                      {row.post ? (
                        <p className="mt-1 line-clamp-2 text-xs italic text-muted-foreground">{row.post.text}</p>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">{C.noPost}</p>
                      )}
                    </div>
                    {row.pagePath && (
                      <a
                        className="shrink-0 text-xs font-medium underline underline-offset-2"
                        href={row.pagePath}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {C.viewPage}
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {row.post && (
                      <a className="text-xs underline underline-offset-2" href={row.post.url} target="_blank" rel="noopener noreferrer">
                        {C.openPost}
                      </a>
                    )}
                    {row.invitePath && !row.champion && (
                      <button
                        type="button"
                        className="text-xs underline underline-offset-2"
                        onClick={() => void copy(new URL(row.invitePath!, window.location.origin).toString())}
                      >
                        {C.copyLink}
                      </button>
                    )}
                  </div>
                  {confirming === row.catalystId ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-muted-foreground">{C.confirmRemove(who)}</p>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                        {HUB_COPY.causes.cancel}
                      </Button>
                      <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => onRemove(row)}>
                        {C.remove}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onChampion(row, !row.champion)}>
                        {row.champion ? C.unmarkChampion : C.markChampion}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(row.catalystId)}>
                        {C.remove}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </>)}</HubRead>
    </section>
  );
}
