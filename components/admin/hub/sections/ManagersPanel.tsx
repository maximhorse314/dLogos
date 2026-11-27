// components/admin/hub/sections/ManagersPanel.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { hubRejectMessage } from "../logic";
import { useHubManagerMutation, useHubManagers } from "../useHubQueries";
import { HubRead } from "../HubRead";

const C = HUB_COPY.managers;

/**
 * Who else runs this podcast's hub (`podcast_managers`). On the podcast entity
 * only; a dLogos admin or any existing manager can add and remove people, and
 * the grant covers the podcast page and all of its nomination pages.
 *
 * Remove asks inline (Cancel / Remove on the row) rather than in a dialog: the
 * hub is already a modal, and a second one would stack under its z-index.
 */
export function ManagersPanel() {
  const managers = useHubManagers();
  const add = useHubManagerMutation("add");
  const remove = useHubManagerMutation("remove");
  const [email, setEmail] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  const candidate = email.trim();

  function onAdd(ev: React.FormEvent) {
    ev.preventDefault();
    if (!candidate || add.isPending) return;
    add.mutate(candidate, {
      onSuccess: (message) => {
        setEmail("");
        toast.success(message);
      },
      onError: (err) => toast.error(hubRejectMessage(err, HUB_COPY.actionFailed)),
    });
  }

  function onRemove(target: string) {
    setConfirming(null);
    remove.mutate(target, {
      onSuccess: (message) => toast.success(message),
      onError: (err) => toast.error(hubRejectMessage(err, HUB_COPY.actionFailed)),
    });
  }

  return (
    <section className={h.section} aria-labelledby="hub-managers-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-managers-title" className={e.sectionTitle}>{C.title}</h3>
      </div>
      <p className={h.sectionHint}>{C.hint}</p>

      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={onAdd}>
        <Input
          type="email"
          aria-label={C.fieldLabel}
          placeholder={C.placeholder}
          value={email}
          onChange={(ev) => setEmail(ev.target.value)}
          autoComplete="off"
          disabled={add.isPending}
        />
        <Button type="submit" size="sm" className="h-9 shrink-0" disabled={!candidate || add.isPending}>
          {C.add}
        </Button>
      </form>

      <HubRead read={managers}>{(managersData) => (<>
        {managersData.length === 0 && <div className={e.empty}>{C.empty}</div>}
        {managersData.length > 0 && (
          <ul className="mt-3 flex flex-col divide-y divide-border rounded-md border border-border">
            {managersData.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2" data-testid="hub-manager">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{m.email}</p>
                  {m.addedByEmail && (
                    <p className="truncate text-xs text-muted-foreground">
                      {C.addedBy(m.addedByEmail)} · <TimeAgoDisplay timestamp={m.createdAt} />
                    </p>
                  )}
                </div>
                {confirming === m.email ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>{C.cancel}</Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => onRemove(m.email)}>{C.remove}</Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    aria-label={C.confirmTitle(m.email)}
                    disabled={remove.isPending || m.id.startsWith("pending-")}
                    onClick={() => setConfirming(m.email)}
                  >
                    {C.remove}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </>)}</HubRead>
      {confirming && <p className={h.sectionHint} aria-live="polite">{C.confirmBody}</p>}
    </section>
  );
}
