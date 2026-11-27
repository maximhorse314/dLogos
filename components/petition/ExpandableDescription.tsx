"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "lucide-react";

interface Source {
  text: string;
  url: string;
  domain: string;
}

// Parse markdown links and extract sources
function parseContentWithSources(text: string): { cleanText: string; sources: Source[] } {
  const linkRegex = /\(\[([^\]]+)\]\(([^)]+)\)\)/g;
  const sources: Source[] = [];
  const seenUrls = new Set<string>();

  // Extract all links and collect unique sources
  let match;
  while ((match = linkRegex.exec(text)) !== null) {
    const [, linkText, url] = match;
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      // Extract domain from URL
      let domain = linkText;
      try {
        const urlObj = new URL(url);
        domain = urlObj.hostname.replace(/^www\./, "");
      } catch {
        // Use linkText as fallback
      }
      sources.push({ text: linkText, url, domain });
    }
  }

  // Remove the markdown links from text, keeping just a clean sentence
  const cleanText = text.replace(linkRegex, "");

  return { cleanText, sources };
}

export function ExpandableDescription({ description }: { description: string }) {
  const [expanded, setExpanded] = useState(false);

  // Parse content and extract sources
  const { cleanText, sources } = useMemo(
    () => parseContentWithSources(description),
    [description]
  );

  // Function to get display text based on expansion state
  const getDisplayText = () => {
    if (expanded) return cleanText;

    // Split by paragraphs first (double newlines or single newlines)
    const paragraphs = cleanText.split(/\n\s*\n|\n/);

    // Count total sentences across all paragraphs
    let totalSentences = 0;
    const sentencesByParagraph: string[][] = [];

    for (const paragraph of paragraphs) {
      const sentences = paragraph.match(/[^\.!\?]+[\.!\?]+\s*/g) || [paragraph];
      sentencesByParagraph.push(sentences);
      totalSentences += sentences.length;
    }

    if (totalSentences <= 6) {
      return cleanText; // If 6 or fewer sentences, show all
    }

    // Build truncated text preserving paragraph structure
    let sentenceCount = 0;
    const truncatedParagraphs: string[] = [];

    for (let i = 0; i < sentencesByParagraph.length && sentenceCount < 4; i++) {
      const sentences = sentencesByParagraph[i];
      const remainingSlots = 4 - sentenceCount;

      if (sentences.length <= remainingSlots) {
        truncatedParagraphs.push(sentences.join(""));
        sentenceCount += sentences.length;
      } else {
        truncatedParagraphs.push(sentences.slice(0, remainingSlots).join(""));
        sentenceCount += remainingSlots;
      }
    }

    return truncatedParagraphs.join("\n\n") + "...";
  };

  // Only show the toggle button if there's more than 6 sentences
  const shouldShowToggle = () => {
    const paragraphs = cleanText.split(/\n\s*\n|\n/);
    let totalSentences = 0;

    for (const paragraph of paragraphs) {
      const sentences = paragraph.match(/[^\.!\?]+[\.!\?]+\s*/g) || [paragraph];
      totalSentences += sentences.length;
    }

    return totalSentences > 6;
  };

  return (
    <div className="space-y-2 mb-8 mt-2">
      <div className="text-foreground/90 whitespace-pre-line">
        {getDisplayText()}
      </div>

      {shouldShowToggle() && (
        <Button
          variant="ghost"
          size="sm"
          className="text-primary hover:text-primary/80 p-0 h-auto font-medium"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "See less" : "See more"}
        </Button>
      )}

      {/* Sources section */}
      {sources.length > 0 && (
        <div className="pt-4 border-t border-border/50">
          <p className="text-xs text-muted-foreground font-medium mb-2">Sources</p>
          <div className="flex flex-wrap gap-2">
            {sources.map((source, index) => (
              <a
                key={index}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-muted px-2 py-1 rounded-md transition-colors"
              >
                {source.domain}
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
} 
