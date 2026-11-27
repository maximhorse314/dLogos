/**
 * PostHogSourceTag
 *
 * A small "via PostHog" pill rendered on PostHog-sourced metric sections (core
 * cards, funnel, acquisition), linking out to the backing PostHog dashboard or
 * insight. Makes it explicit which sections are PostHog-tracked — as opposed to
 * the DB-sourced "Nominations Taking Off" panel, which carries no tag.
 */
import { ArrowUpRight } from "lucide-react";

interface PostHogSourceTagProps {
  /** PostHog dashboard or insight URL to open. */
  href: string;
  /** Tooltip text (defaults to a generic source note). */
  label?: string;
}

export function PostHogSourceTag({ href, label }: PostHogSourceTagProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={label ?? "Source: PostHog — open the backing dashboard/insight"}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
    >
      via PostHog
      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
    </a>
  );
}
