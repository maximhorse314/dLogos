// components/admin/hub/sections/LinksPanel.tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { hubRejectMessage } from "../logic";
import { useHubData } from "../HubDataSourceContext";
import { useHubLinks, useInvalidateHub } from "../useHubQueries";
import { HubRead } from "../HubRead";
import { regenerateStoredCards } from "../storedCards";
import { HUB_ALIAS_MAX_LENGTH } from "@/schemas/adminHub";
import { invalidateShareLinkCache } from "@/lib/urlAliases/shareLinkClient";
import type { HubAliasCheck } from "../types";

/**
 * Short links for this page: `dlogos.xyz/d/<alias>`.
 *
 * CHECK BEFORE CONFIRM (Ankit). The field asks the server whether an alias is
 * free, on a debounce, and Confirm stays disabled until it hears yes. That is a
 * courtesy, not the guarantee: the UNIQUE index decides, and a create that loses
 * a race surfaces the route's own "That link is taken." rather than a generic
 * failure.
 *
 * THE CHECK IS RACED-PROOFED BY SEQUENCE, not by cancellation. Every request
 * carries the alias it asked about, and a reply whose alias is no longer what is
 * in the field is DROPPED — otherwise a slow answer for "jr" lands after a fast
 * one for "jre" and the admin is told the wrong word is taken.
 *
 * EVERY CHANGE RE-RENDERS THIS PAGE'S STORED CARDS. The link marked Shared is
 * the one the cards print, and creating, removing or turning off a link can
 * change which one that is. The route also queues the page for the release job;
 * re-rendering here means the admin does not wait for a deploy to see it.
 */

const CHECK_DEBOUNCE_MS = 350;

export function LinksPanel() {
  const { source, entity } = useHubData();
  const links = useHubLinks();
  const invalidate = useInvalidateHub();
  const [alias, setAlias] = useState("");
  const [check, setCheck] = useState<HubAliasCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  // The field's current value, read inside the async reply so a stale answer can
  // recognise itself as stale.
  const latest = useRef("");

  const candidate = alias.trim().toLowerCase();

  useEffect(() => {
    // Assigned HERE, not during render: the effect is also where the staleness
    // guard reads it, so the write and the read stay in one place.
    latest.current = candidate;
    // The field's handler already cleared the previous answer and set `checking`.
    if (!candidate) return;
    const t = setTimeout(async () => {
      try {
        const result = await source.checkAlias(entity, candidate);
        if (latest.current !== candidate) return;
        setCheck(result);
      } catch {
        // A check that did not answer says nothing. It must not read as "free"
        // (Confirm would offer a create that then 409s) nor as "taken" (which
        // would be a claim about a link nobody looked at).
        if (latest.current === candidate) setCheck(null);
      } finally {
        if (latest.current === candidate) setChecking(false);
      }
    }, CHECK_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [candidate, source, entity]);

  const free = check !== null && check.alias === candidate && check.available;

  /**
   * The printed link may have just changed: re-render this page's stored cards
   * now. Reads the gallery itself rather than the panel's query snapshot, which
   * may not have answered yet. Says "updated" only when a card was drawn; with
   * nothing stored there is nothing to report beyond the link change itself.
   */
  async function refreshCards() {
    invalidateShareLinkCache();
    let result: { ok: number; failed: number };
    try {
      result = await regenerateStoredCards(source, entity);
    } catch {
      result = { ok: 0, failed: 1 };
    }
    if (result.failed) toast.error(HUB_COPY.links.cardsNotUpdated);
    else if (result.ok) toast.success(HUB_COPY.links.cardsUpdated);
  }

  async function create() {
    if (!free || busy) return;
    setBusy(true);
    try {
      await source.createAlias(entity, candidate);
      setAlias("");
      setCheck(null);
      await invalidate();
      toast.success(HUB_COPY.links.created);
      await refreshCards();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setBusy(false);
    }
  }

  async function remove(value: string) {
    if (!window.confirm(HUB_COPY.links.confirmRemove(value))) return;
    setBusy(true);
    try {
      await source.removeAlias(entity, value);
      await invalidate();
      toast.success(HUB_COPY.links.removed);
      await refreshCards();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(value: string, disabled: boolean) {
    setBusy(true);
    try {
      await source.setAliasDisabled(entity, value, disabled);
      await invalidate();
      toast.success(disabled ? HUB_COPY.links.turnedOff : HUB_COPY.links.turnedOn);
      await refreshCards();
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(HUB_COPY.links.fullUrl(value));
      toast.success(HUB_COPY.links.copied);
    } catch {
      // Rejects with a DOMException whose text is the browser's, not ours, and
      // the useful thing to say is what the admin can do instead.
      toast.error(HUB_COPY.links.copyFailed);
    }
  }

  const status = !candidate
    ? null
    : checking
      ? HUB_COPY.links.checking
      : check === null || check.alias !== candidate
        ? null
        : check.available
          ? HUB_COPY.links.available
          : check.reason === "format"
            ? HUB_COPY.links.badFormat
            : HUB_COPY.links.taken;

  return (
    <section className={h.section} aria-labelledby="hub-links-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-links-title" className={e.sectionTitle}>{HUB_COPY.links.title}</h3>
      </div>
      <p className={h.sectionHint}>{HUB_COPY.links.hint}</p>
      <p className={h.sectionHint}>{HUB_COPY.links.sharedHint}</p>

      <div className={h.actions}>
        <input
          className={h.field}
          value={alias}
          onChange={(ev) => {
            setAlias(ev.target.value);
            // A new candidate drops the old answer; the effect checks it after the debounce.
            const next = ev.target.value.trim().toLowerCase();
            if (next !== candidate) {
              setCheck(null);
              setChecking(!!next);
            }
          }}
          placeholder={HUB_COPY.links.placeholder}
          maxLength={HUB_ALIAS_MAX_LENGTH}
          aria-label={HUB_COPY.links.fieldLabel}
          aria-describedby="hub-links-status"
        />
        <button
          type="button"
          className={`${e.btnPrimary} ${h.btnSm}`}
          disabled={busy || !free}
          onClick={create}
        >{HUB_COPY.links.create}</button>
      </div>
      {/* aria-live so the answer reaches a screen reader as it changes, not only
          the sighted admin watching the word turn green. */}
      <p className={h.sectionHint} id="hub-links-status" aria-live="polite" data-testid="hub-link-status">
        {status ?? ""}
      </p>

      <HubRead read={links}>{(linksData) => (<>
        {linksData.length === 0 && <div className={e.empty}>{HUB_COPY.links.empty}</div>}
        {linksData.length > 0 && (
          <div className={h.list}>
            {linksData.map((link) => (
              <div key={link.id} className={h.row} data-testid="hub-link">
                <div className={h.rowBody}>
                  <p className={h.rowTitle}>
                    <a href={HUB_COPY.links.href(link.alias)} target="_blank" rel="noreferrer">{HUB_COPY.links.url(link.alias)}</a>
                    {link.disabled && <span className={`${h.chip} ${h.chipWarn}`}>{HUB_COPY.links.disabled}</span>}
                    {link.source === "auto" && <span className={h.chip}>{HUB_COPY.links.auto}</span>}
                    {link.shared && <span className={`${h.chip} ${h.chipOk}`}>{HUB_COPY.links.shared}</span>}
                  </p>
                </div>
                <div className={h.actions}>
                  <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => copy(link.alias)}>{HUB_COPY.links.copy}</button>
                  <button
                    type="button"
                    className={`${e.btnSecondary} ${h.btnSm}`}
                    disabled={busy}
                    onClick={() => toggle(link.alias, !link.disabled)}
                  >{link.disabled ? HUB_COPY.links.turnOn : HUB_COPY.links.turnOff}</button>
                  <button type="button" className={`${e.btnSecondary} ${h.btnSm} ${h.btnDanger}`} disabled={busy} onClick={() => remove(link.alias)}>{HUB_COPY.links.remove}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </>)}</HubRead>
    </section>
  );
}
