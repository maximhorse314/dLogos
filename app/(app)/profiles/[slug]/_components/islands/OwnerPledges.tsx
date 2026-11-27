"use client";

import { useEffect, useState } from "react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "../fanProfile.module.css";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import { pledgeContractStands, pledgeStateLabel } from "@/lib/pledging/pledgeStands";
import type { PledgeContract } from "@/interfaces/pledge";
import { pledgeDeepLinkHref } from "@/lib/pledges/deepLink";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { loadMyPledges } from "@/app/_shared/pledges/actions";

/**
 * The fan profile's OWNER-ONLY pledges strip — a copy of `FanPledgesStrip`
 * (P6a U8, P6-R3: a fan's pledge history is read from the self-scoped endpoint
 * and shown to nobody else). Mounted only when the server says the viewer IS
 * the profile and the host shows pledging, so no visitor's browser makes the
 * request. Read through `loadMyPledges` with the fan's own access token, as the
 * fan dashboard does: pledges are read only for a verified Supabase session,
 * which the server's identity cookie is not. Renders nothing
 * until there is at least one pledge.
 */
export function OwnerPledges() {
  const [rows, setRows] = useState<PledgeContract[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { getFEAccessToken } = await import("@/utils/auth");
      const token = await getFEAccessToken().catch(() => null);
      if (!token || cancelled) return;
      try {
        const result = await loadMyPledges(token);
        if (!cancelled && result.success && Array.isArray(result.data)) setRows(result.data);
      } catch (error) {
        console.error("[profile] pledges read failed", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (rows.length === 0) return null;

  return (
    <section className={e.section} data-fan-pledges>
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle}>{PLEDGE_DISCOVERY_COPY.ownerStripTitle}</h2>
        <SiteLink href="/pledges" className={`${e.btn} ${e.btnSecondary}`}>
          {PLEDGE_DISCOVERY_COPY.ownerStripManageLink}
        </SiteLink>
      </div>

      <ul className={s.pledgeList}>
        {rows.map((p) => {
          const stands = pledgeContractStands(p);
          const state = pledgeStateLabel(p.status, p.conditional_status);
          return (
            <li key={p.id} className={s.pledgeRow}>
              {/* The dashboard opened on this pledge (`?pledge=<id>`, the contract the
                  notification hrefs use) — there is no `/pledges/<id>` page. */}
              <SiteLink href={pledgeDeepLinkHref(p.id)} className={s.pledgeRowLink} data-pledge-stands={stands ? "true" : "false"}>
                <span className={s.pledgeAmount}>{formatCents(p.total_amount_cents)}</span>
                <span className={s.pledgeTarget}>{p.guest_name ? `${p.guest_name} on ${p.podcast_name}` : p.podcast_name}</span>
                {/* A LABEL, never a silently missing row: a lapsed or revoked pledge is still the fan's record. */}
                {state ? <span className={s.pledgeState}>{state}</span> : null}
              </SiteLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
