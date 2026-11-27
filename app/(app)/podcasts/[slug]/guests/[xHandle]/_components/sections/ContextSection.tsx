import { marked } from "marked";
import { ArrowUpRight } from "lucide-react";
import { ExternalLinkIcon } from "@radix-ui/react-icons";
import Text from "@/components/ui/atoms/typography/Text";
import { profileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import { stripHtml } from "@/utils/stripHtml";
import { cn } from "@/utils/utils";
import type { EntitySectionProps } from "../../_lib/sectionTypes";
import type { ContextFit } from "../../_lib/skeletonFit";
import { SectionShell, PILL_BUTTON_CLASS } from "@/app/_shared/primitives/SectionShell";
import { NomineeAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * "The Case for This Conversation" — server copy of
 * `components/nomination/NominationContextSection.tsx` with its `episodeCards`
 * (`NominationEpisodeCards`, `components/nomination/NominationEpisodeSection.tsx`)
 * as the Pages route passes them.
 *
 * `HighlightsCollapsible` (maxHeight 200) is a hidden checkbox: the body is
 * clipped at 200px with the fade until `.ctx-more` is checked, and the sources
 * (which the canonical only mounts while expanded) are hidden until then too.
 */

const DEFAULT_TITLE = "The Case for This Conversation";
const COLLAPSED_PX = 200;
const MORE_ID = "context-more";

interface Source {
  title: string;
  url: string;
  source?: string;
}

// Copied from NominationContextSection.tsx (a "use client" module, so it can't be
// imported here). Format: "Sources:\n- Title (URL)\n- Source: Title (URL)".
function parseSourcesFromText(text: string): { content: string; extractedSources: Source[] } {
  if (!text) return { content: "", extractedSources: [] };

  const sourcesMatch = text.match(/\n*Sources:\s*\n/i);
  if (!sourcesMatch) {
    return { content: text, extractedSources: [] };
  }

  const sourcesIndex = sourcesMatch.index!;
  const mainContent = text.slice(0, sourcesIndex).trim();
  const sourcesSection = text.slice(sourcesIndex + sourcesMatch[0].length);

  const extractedSources: Source[] = [];
  const sourceLineRegex = /^[-–•]\s*(.+?)\s*\(?(https?:\/\/[^\s)]+)\)?$/gm;
  let match;

  while ((match = sourceLineRegex.exec(sourcesSection)) !== null) {
    const titlePart = match[1].trim();
    const url = match[2];

    const sourceNameMatch = titlePart.match(/^([^:]+):\s*(.+)$/);
    if (sourceNameMatch) {
      extractedSources.push({ source: sourceNameMatch[1].trim(), title: sourceNameMatch[2].trim(), url });
    } else {
      try {
        const hostname = new URL(url).hostname.replace("www.", "");
        extractedSources.push({ source: hostname, title: titlePart, url });
      } catch {
        extractedSources.push({ title: titlePart, url });
      }
    }
  }

  return { content: mainContent, extractedSources };
}

function sourceLabel(source: Source): string {
  if (source.source) return source.source;
  try {
    return new URL(source.url).hostname.replace("www.", "");
  } catch {
    return source.url;
  }
}

/**
 * Does the body overflow 200px? The canonical measures it after mount
 * (ResizeObserver); here it's estimated from the markdown, per breakpoint, so
 * the pill and fade can be toggled with `md:` classes:
 *
 * - the prose renders at 16px / `leading-relaxed` (26px lines), ~7.8px a glyph;
 * - the column is ~342px wide on a 390px phone (Grid `px-6`) → ~44 chars a line,
 *   and ~690-760px from md up (single column at md, main column beside the
 *   356px rail at lg/xl) → ~88 chars a line;
 * - every source line is its own visual line (`breaks: true`), a blank line
 *   starts a new paragraph (+20px, prose's paragraph gap).
 *
 * A breakpoint the estimate calls "fits" is left unclipped rather than clipped
 * without a pill, so an underestimate shows the whole text instead of hiding it.
 */
function estimateBodyPx(markdown: string, charsPerLine: number): number {
  const PARAGRAPH_GAP = 20;
  const LINE = 26;
  let px = 0;
  let paragraphs = 0;
  for (const block of markdown.split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim());
    if (lines.length === 0) continue;
    paragraphs += 1;
    for (const line of lines) {
      const text = line.replace(/[*_`#>]|\[|\]\([^)]*\)/g, "").trim();
      px += Math.max(1, Math.ceil(text.length / charsPerLine)) * LINE;
    }
  }
  return px + Math.max(0, paragraphs - 1) * PARAGRAPH_GAP;
}

function EpisodeCards({ model }: EntitySectionProps) {
  const { podcast, nominee } = model.core;
  const speakerName = model.nomineeName;
  const podcastName = podcast.name || "";
  const podcastHost = podcast.host || "";

  const speakerBlurb =
    (nominee.bio || "").trim() ||
    `Nominated by the dLogos community for a long-form conversation on ${podcastName}.`;
  const podcastBlurb =
    stripHtml(podcast.description).trim() ||
    (podcastHost
      ? `Long-form conversations hosted by ${podcastHost}.`
      : `Long-form, in-depth conversations on ${podcastName}.`);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Guest — gold ring */}
      {/* The nominee opens AS A SPEAKER (`?v=speaker`): the nomination is the context,
          even for a nominee node_type would show as a fan. Linked by slug, the profile
          page's only key. */}
      <SiteLink
        href={withProfileView(profileUrl(nominee.slug || model.core.resolvedNominee.slug || ""), "speaker")}
        className="group relative flex items-start gap-4 rounded-2xl border border-[#342249]/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] p-4 hover:border-dld-gold2/60 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(37,22,51,0.10)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all duration-200"
      >
        <div className="relative w-20 h-20 flex-shrink-0">
          <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
            <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[3px] overflow-hidden">
              <NomineeAvatar src={nominee.image_url} name={speakerName} initialsClassName="text-lg" sizes="80px" />
            </div>
          </div>
        </div>
        <div className="min-w-0 pr-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk">Guest</div>
          <div className="font-author text-lg font-bold text-gray-900 dark:text-white truncate">{speakerName}</div>
          <p className="mt-1 min-h-[60px] text-sm text-gray-600 dark:text-gray-300 line-clamp-3">{speakerBlurb}</p>
        </div>
        <ArrowUpRight className="absolute top-3 right-3 w-4 h-4 text-gray-400 group-hover:text-dld-goldInk transition-colors" />
      </SiteLink>

      {/* Podcast — purple ring */}
      <SiteLink
        href={`/podcasts/${podcast.slug || ""}`}
        prefetch={false}
        className="group relative flex items-start gap-4 rounded-2xl border border-[#342249]/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] p-4 hover:border-dld-violet/60 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(37,22,51,0.10)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all duration-200"
      >
        <div className="relative w-20 h-20 flex-shrink-0">
          <div
            className="absolute inset-0 rounded-2xl p-[2px]"
            style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
          >
            <div className="w-full h-full rounded-xl bg-white dark:bg-[#0e0b16] p-[3px]">
              <ShowArtwork name={podcastName} src={podcast.image_url} alt="" width={80} className="h-full rounded-lg" />
            </div>
          </div>
        </div>
        <div className="min-w-0 pr-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-dld-violet">Podcast</div>
          <div className="font-author text-lg font-bold text-gray-900 dark:text-white truncate">{podcastName}</div>
          <p className="mt-1 min-h-[60px] text-sm text-gray-600 dark:text-gray-300 line-clamp-3">{podcastBlurb}</p>
        </div>
        <ArrowUpRight className="absolute top-3 right-3 w-4 h-4 text-gray-400 group-hover:text-dld-violet transition-colors" />
      </SiteLink>
    </div>
  );
}

export async function ContextSection({ model }: EntitySectionProps) {
  const { podcast, nominee, metadataRow } = model.core;
  // The Pages route renders the section only once `nominationData` exists.
  if (!podcast || !nominee) return null;

  const hook: string | null = metadataRow?.hook || null;
  const whyThisMatters: string = metadataRow?.why_this_matters || "";
  const sources: Source[] = Array.isArray(metadataRow?.sources) ? metadataRow.sources : [];

  const { content: parsedContent, extractedSources } = parseSourcesFromText(whyThisMatters);
  const existingUrls = new Set(sources.map((s) => s.url));
  const allSources = [...sources, ...extractedSources.filter((s) => !existingUrls.has(s.url))];

  const hasContent = hook || parsedContent || allSources.length > 0;

  const overflowsMobile = parsedContent ? estimateBodyPx(parsedContent, 44) > COLLAPSED_PX : false;
  const overflowsDesktop = parsedContent ? estimateBodyPx(parsedContent, 88) > COLLAPSED_PX : false;
  const collapsible = overflowsMobile || overflowsDesktop;
  // Per-breakpoint visibility of the pill / fade / clip (see estimateBodyPx).
  // Literal class strings so Tailwind's scanner sees every one.
  const shownAt = (display: "flex" | "block") =>
    cn(
      overflowsMobile ? display : "hidden",
      overflowsDesktop ? (display === "flex" ? "md:flex" : "md:block") : "md:hidden",
    );

  const subtitle = model.subtitleFor("context");

  return (
    <SectionShell
      title={model.titleFor("context") || DEFAULT_TITLE}
      subtitle={subtitle || undefined}
      className="why-this-matters pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10"
      deferPaint={false}
    >
      <div className="space-y-4">
        <EpisodeCards model={model} />

        {!hasContent && (
          <div className="bg-gray-50 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl p-6 text-center">
            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-3">
              No context yet for this conversation.
            </Text>
          </div>
        )}

        {hook && (
          <div className="bg-purple-50 dark:bg-purple-950/30 border-l-4 border-purple-500 rounded-r-lg p-4">
            <div
              className="prose prose-sm dark:prose-invert max-w-none text-gray-900 dark:text-white leading-relaxed font-semibold [&>p]:mb-0"
              dangerouslySetInnerHTML={{ __html: marked.parse(hook, { async: false, breaks: true }) as string }}
            />
          </div>
        )}

        {collapsible && (
          <input id={MORE_ID} type="checkbox" className="ctx-more sr-only" aria-label="Show more context" />
        )}

        {parsedContent && (
          <div>
            <div className="relative">
              <div
                className={cn(
                  "overflow-clip transition-[max-height] duration-500 ease-in-out [.ctx-more:checked~div_&]:max-h-none",
                  overflowsMobile ? "max-h-[200px]" : "max-h-none",
                  overflowsDesktop ? "md:max-h-[200px]" : "md:max-h-none",
                )}
              >
                <div
                  className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 leading-relaxed [&>p]:mb-3 [&>ul]:mb-3 [&>ol]:mb-3"
                  dangerouslySetInnerHTML={{ __html: marked.parse(parsedContent, { async: false, breaks: true }) as string }}
                />
              </div>
              {collapsible && (
                <div
                  className={cn(
                    "absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-white via-white/80 dark:from-[#0e0b16] dark:via-[#0e0b16]/80 to-transparent pointer-events-none [.ctx-more:checked~div_&]:hidden",
                    shownAt("block"),
                  )}
                />
              )}
            </div>
            {collapsible && (
              <div className={cn("justify-center mt-6 mb-8", shownAt("flex"))}>
                <label htmlFor={MORE_ID} data-collapse-scroll className={cn(PILL_BUTTON_CLASS, "cursor-pointer select-none")}>
                  <span className="[.ctx-more:checked~div_&]:hidden">Show more</span>
                  <span className="hidden [.ctx-more:checked~div_&]:inline">Show less</span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Only reachable through the pill, exactly like the canonical's `isExpanded`. */}
        {collapsible && allSources.length > 0 && (
          <div className="space-y-2 pt-2 hidden [.ctx-more:checked~&]:block">
            <Text variant="caption" as="h4" className="text-gray-700 dark:text-gray-300 uppercase tracking-wide">
              Sources
            </Text>
            <div className="flex flex-wrap gap-2">
              {allSources.map((source, index) => (
                <a
                  key={index}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm bg-gray-100 dark:bg-dld-white/10 text-gray-700 dark:text-gray-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 hover:text-purple-700 dark:hover:text-purple-300 transition-colors border border-gray-200 dark:border-dld-white/10 hover:border-purple-300 dark:hover:border-purple-700"
                >
                  <span className="truncate max-w-[200px]">{sourceLabel(source)}</span>
                  <ExternalLinkIcon className="w-3 h-3 flex-shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </SectionShell>
  );
}

/** What sets the section's height, for the skeleton fit (`_lib/skeletonFit.ts` `contextBody`): the
 *  same title, hook, "why" and clip decisions the section renders with. */
export function contextFitOf(model: EntitySectionProps["model"]): ContextFit {
  const { metadataRow } = model.core;
  const hook: string | null = metadataRow?.hook || null;
  const sources: Source[] = Array.isArray(metadataRow?.sources) ? metadataRow.sources : [];
  const { content, extractedSources } = parseSourcesFromText(metadataRow?.why_this_matters || "");
  return {
    title: model.titleFor("context") || DEFAULT_TITLE,
    subtitle: model.subtitleFor("context") || null,
    hook,
    body: content,
    clipped: {
      m: content ? estimateBodyPx(content, 44) > COLLAPSED_PX : false,
      d: content ? estimateBodyPx(content, 88) > COLLAPSED_PX : false,
    },
    empty: !(hook || content || sources.length > 0 || extractedSources.length > 0),
  };
}
