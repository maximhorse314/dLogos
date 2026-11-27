import { Suspense, type AnchorHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/utils/utils";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { livePledgeOffer } from "../lib/pledgeOffers";
import { SiteLink } from "../primitives/SiteLink";

type FlowVoteLinkProps = {
  podcast: string;
  /** The nominee's profile slug. */
  guest: string;
  /** The caller's own path: the flow's Close comes back to it. */
  returnTo: string;
  /** The pair's pledge offer when the caller read it with its own data; omitted: this link reads it (a hole). */
  offer?: boolean;
  className?: string;
  children: ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "className" | "children" | "onClick">;

/**
 * A VOTE ON A PAIR THROUGH THE NOMINATE FLOW (a card's Vote, a leaderboard row's): the quick entry
 * on the step the server opens after the vote, Pledge when the pair offers one, else Shape
 * (`nominateFlowHref({ pledgeOffer })`), so the flow never redirects (docs/routes/nominate.md,
 * "Callers link the step").
 *
 * With `offer`, the link. Without it (a list built at deploy, which cannot hold content-tier data),
 * a hole: the same element, pending (no href, pulsing) until the request's batch answers
 * (`livePledgeOffer`: one read for every card on the page), then the link.
 */
export function FlowVoteLink({ podcast, guest, returnTo, offer, className, children, ...rest }: FlowVoteLinkProps) {
  if (offer !== undefined) {
    return (
      <SiteLink href={nominateFlowHref({ entry: "quick", podcast, guest, returnTo, pledgeOffer: offer })} className={className} {...rest}>
        {children}
      </SiteLink>
    );
  }
  return (
    <Suspense fallback={<FlowVotePending className={className} label={rest["aria-label"]}>{children}</FlowVotePending>}>
      <LiveFlowVoteLink podcast={podcast} guest={guest} returnTo={returnTo} className={className} {...rest}>
        {children}
      </LiveFlowVoteLink>
    </Suspense>
  );
}

async function LiveFlowVoteLink(props: Omit<FlowVoteLinkProps, "offer">) {
  const offer = await livePledgeOffer({ podcastSlug: props.podcast, nomineeSlug: props.guest });
  return <FlowVoteLink {...props} offer={offer} />;
}

/** The link while its offer is on its way: its own element and size, disabled and pulsing. */
export function FlowVotePending({ className, label, children }: { className?: string; label?: string; children: ReactNode }) {
  return (
    <span className={cn(className, "animate-pulse cursor-progress")} role="link" aria-disabled="true" aria-busy="true" aria-label={label}>
      {children}
    </span>
  );
}
