"use client";

import React, { useState, useMemo, useRef } from "react";
import { ExternalLinkIcon, Pencil1Icon } from "@radix-ui/react-icons";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import Text from "@/components/ui/atoms/typography/Text";
import { marked } from "marked";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { HighlightsCollapsible } from "@/components/podcast/v3/HighlightsCollapsible";

interface Source {
  title: string;
  url: string;
  source?: string; // e.g., "NBC News"
}

interface NominationContextSectionProps {
  hook?: string | null;
  whyThisMatters?: string | null;
  sources?: Source[];
  speakerName: string;
  // Admin edit mode
  isAdmin?: boolean;
  onEdit?: () => void;
  isEditing?: boolean;
  hideTitle?: boolean;
  onSeedWithAI?: () => void;
  isSeedingWithAI?: boolean;
  onPasteFromClaude?: () => void;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
  /** Optional guest+podcast cards rendered at the top of the section body. */
  episodeCards?: React.ReactNode;
}

// Parse sources from whyThisMatters text content
// Format: "Sources:\n- Title (URL)\n- Source: Title (URL)"
function parseSourcesFromText(text: string): { content: string; extractedSources: Source[] } {
  if (!text) return { content: "", extractedSources: [] };

  // Find "Sources:" section (case insensitive)
  const sourcesMatch = text.match(/\n*Sources:\s*\n/i);
  if (!sourcesMatch) {
    return { content: text, extractedSources: [] };
  }

  const sourcesIndex = sourcesMatch.index!;
  const mainContent = text.slice(0, sourcesIndex).trim();
  const sourcesSection = text.slice(sourcesIndex + sourcesMatch[0].length);

  const extractedSources: Source[] = [];
  // Match lines like "- Title (URL)" or "- Source: Title (URL)"
  const sourceLineRegex = /^[-–•]\s*(.+?)\s*\(?(https?:\/\/[^\s)]+)\)?$/gm;
  let match;

  while ((match = sourceLineRegex.exec(sourcesSection)) !== null) {
    const titlePart = match[1].trim();
    const url = match[2];

    // Check if title has "Source: Title" format
    const sourceNameMatch = titlePart.match(/^([^:]+):\s*(.+)$/);
    if (sourceNameMatch) {
      extractedSources.push({
        source: sourceNameMatch[1].trim(),
        title: sourceNameMatch[2].trim(),
        url,
      });
    } else {
      // Try to extract domain as source name
      try {
        const hostname = new URL(url).hostname.replace("www.", "");
        extractedSources.push({
          source: hostname,
          title: titlePart,
          url,
        });
      } catch {
        extractedSources.push({
          title: titlePart,
          url,
        });
      }
    }
  }

  return { content: mainContent, extractedSources };
}

export function NominationContextSection({
  hook,
  whyThisMatters,
  sources = [],
  speakerName,
  isAdmin = false,
  onEdit,
  isEditing = false,
  hideTitle = false,
  onSeedWithAI,
  isSeedingWithAI = false,
  onPasteFromClaude,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
  episodeCards,
}: NominationContextSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);

  // Parse sources from whyThisMatters text and combine with sources prop
  const { content: parsedContent, extractedSources } = useMemo(
    () => parseSourcesFromText(whyThisMatters || ""),
    [whyThisMatters]
  );

  // Combine extracted sources with passed sources (avoid duplicates by URL)
  const allSources = useMemo(() => {
    const combined = [...sources];
    const existingUrls = new Set(sources.map(s => s.url));
    for (const extracted of extractedSources) {
      if (!existingUrls.has(extracted.url)) {
        combined.push(extracted);
      }
    }
    return combined;
  }, [sources, extractedSources]);

  const hasContent = hook || parsedContent || allSources.length > 0;

  return (
    <section className="why-this-matters pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      {hideTitle ? (
        renderBody()
      ) : (
        <V3SectionHeader
          title="The Case for This Conversation"
          collapsible={false}
          subtitle={
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle={null}
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
          }
          titleNode={(isStuck) => (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="The Case for This Conversation"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          )}
          rightContent={
            isAdmin ? (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
                onEditManually={onEdit}
                onSeedWithAI={onSeedWithAI}
                isSeedingWithAI={isSeedingWithAI}
                onPasteFromClaude={onPasteFromClaude}
              />
            ) : undefined
          }
        >
          {renderBody()}
        </V3SectionHeader>
      )}
    </section>
  );

  function renderBody() {
    return (
      <div className="space-y-4">
        {episodeCards}
        {/* Empty state — visible to everyone so signed-out users see the section
            instead of a blank space. Admin-only CTAs render only for admins. */}
        {!hasContent && (
          <div className="bg-gray-50 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl p-6 text-center">
            <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-3">
              {isAdmin
                ? "Add context to help supporters understand why this conversation matters."
                : "No context yet for this conversation."}
            </Text>
            {isAdmin && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onEdit}
                  disabled={isEditing || isSeedingWithAI}
                >
                  {isEditing ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <Pencil1Icon className="w-4 h-4 mr-1" />
                  )}
                  {isEditing ? "Generating..." : "Add Context"}
                </Button>
                {onSeedWithAI && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onSeedWithAI}
                    disabled={isSeedingWithAI || isEditing}
                  >
                    {isSeedingWithAI ? (
                      <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 mr-1" />
                    )}
                    {isSeedingWithAI ? "Seeding..." : "Seed with AI"}
                  </Button>
                )}
                {onPasteFromClaude && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onPasteFromClaude}
                    disabled={isSeedingWithAI || isEditing}
                  >
                    Paste from Claude
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Hook - Headline pitch */}
        {hook && (
          <div className="bg-purple-50 dark:bg-purple-950/30 border-l-4 border-purple-500 rounded-r-lg p-4">
            <div
              className="prose prose-sm dark:prose-invert max-w-none text-gray-900 dark:text-white leading-relaxed font-semibold [&>p]:mb-0"
              dangerouslySetInnerHTML={{ __html: marked.parse(hook, { async: false, breaks: true }) as string }}
            />
          </div>
        )}

        {/* Why This Matters body */}
        {parsedContent && (
          <HighlightsCollapsible
            maxHeight={200}
            onExpandedChange={setIsExpanded}
          >
            <div
              className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 leading-relaxed [&>p]:mb-3 [&>ul]:mb-3 [&>ol]:mb-3"
              dangerouslySetInnerHTML={{ __html: marked.parse(parsedContent, { async: false, breaks: true }) as string }}
            />
          </HighlightsCollapsible>
        )}

        {/* Sources as Pills — only revealed when the body is expanded */}
        {isExpanded && allSources.length > 0 && (
          <div className="space-y-2 pt-2">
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
                  <span className="truncate max-w-[200px]">
                    {source.source || new URL(source.url).hostname.replace("www.", "")}
                  </span>
                  <ExternalLinkIcon className="w-3 h-3 flex-shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
}
