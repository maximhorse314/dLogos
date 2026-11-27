import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/atoms/button/Button";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import {
  Loader2,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Lightbulb,
  Mic,
  FileText,
  HelpCircle,
  Users,
  ChevronDown,
  ChevronRight,
  Clock,
  AlertCircle,
} from "lucide-react";
import { useGuestResearch, GuestResearchDossier } from "@/hooks/useGuestResearch";
import { useToast } from "@/components/ui/use-toast";

interface GuestResearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  guest: {
    id: string;
    name: string;
    handle: string;
    image: string;
  };
  podcastId: string;
  podcastName: string;
}

// Collapsible section component
const CollapsibleSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  isEmpty?: boolean;
}> = ({ title, icon, defaultOpen = true, children, isEmpty = false }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-gray-100 dark:border-gray-800 last:border-0">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-3 w-full py-4 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors px-1 -mx-1 rounded"
      >
        <span className="text-gray-400 dark:text-gray-500">
          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </span>
        <span className="text-gray-600 dark:text-gray-400">{icon}</span>
        <span className="font-medium text-gray-900 dark:text-white flex-1">{title}</span>
        {isEmpty && (
          <span className="text-xs text-gray-400 dark:text-gray-500">No data</span>
        )}
      </button>
      {isOpen && !isEmpty && <div className="pb-4 pl-7">{children}</div>}
    </div>
  );
};

// Content type icon
const ContentTypeIcon: React.FC<{ type: string }> = ({ type }) => {
  switch (type) {
    case "podcast":
    case "interview":
      return <Mic className="w-4 h-4" />;
    case "video":
    case "talk":
      return <FileText className="w-4 h-4" />;
    default:
      return <FileText className="w-4 h-4" />;
  }
};

export const GuestResearchModal: React.FC<GuestResearchModalProps> = ({
  isOpen,
  onClose,
  guest,
  podcastId,
  podcastName,
}) => {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const {
    dossier,
    isLoading,
    isGenerating,
    error,
    generate,
    regenerate,
  } = useGuestResearch({
    podcastId,
    xHandle: guest.handle,
    enabled: isOpen,
  });

  // Auto-generate if no dossier exists when modal opens
  useEffect(() => {
    if (isOpen && !isLoading && !dossier && !isGenerating && !error) {
      // Delay slightly to allow modal animation
      const timer = setTimeout(() => {
        generate().catch((err) => {
          toast({
            title: "Research failed",
            description: err.message || "Failed to generate research. Please try again.",
            variant: "destructive",
          });
        });
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isLoading, dossier, isGenerating, error, generate, toast]);

  const handleRegenerate = async () => {
    try {
      await regenerate();
      toast({
        title: "Research updated",
        description: "Fresh research has been generated.",
      });
    } catch (err) {
      toast({
        title: "Regeneration failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const copyToClipboard = async () => {
    if (!dossier) return;

    const text = formatDossierAsText(dossier, guest.name);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({
        title: "Copied to clipboard",
        description: "Research dossier has been copied.",
      });
    } catch (err) {
      toast({
        title: "Copy failed",
        description: "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col bg-white dark:bg-[#171226] border-gray-200 dark:border-gray-800 p-0">
        <DialogHeader className="px-6 py-5 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Avatar src={guest.image} alt={guest.name} size="md" variant="circle" />
              <div>
                <DialogTitle className="text-base font-semibold text-gray-900 dark:text-white">
                  Research: {guest.name}
                </DialogTitle>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {guest.handle}
                </p>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* Loading state */}
          {(isLoading || isGenerating) && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="w-8 h-8 text-gray-400 animate-spin mb-4" />
              <p className="text-gray-600 dark:text-gray-400 font-medium">
                {isGenerating ? "Researching..." : "Loading..."}
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                {isGenerating
                  ? "Searching the web for comprehensive intel. This may take up to 2 minutes."
                  : "Fetching existing research..."}
              </p>
            </div>
          )}

          {/* Error state */}
          {error && !isLoading && !isGenerating && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <AlertCircle className="w-8 h-8 text-red-500 mb-4" />
              <p className="text-gray-600 dark:text-gray-400 font-medium">
                Research failed
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-500 mt-1 mb-4">
                {error.message || "Unable to generate research. Please try again."}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => generate()}
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Try Again
              </Button>
            </div>
          )}

          {/* Dossier content */}
          {dossier && !isLoading && !isGenerating && (
            <div className="space-y-0">
              {/* Contrarian Ideas */}
              <CollapsibleSection
                title="3 Most Interesting/Contrarian Ideas"
                icon={<Lightbulb className="w-4 h-4" />}
                isEmpty={!dossier.contrarian_ideas?.length}
              >
                <div className="space-y-4">
                  {dossier.contrarian_ideas?.map((idea, index) => (
                    <div key={index} className="space-y-1">
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        {index + 1}. {idea.idea}
                      </p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {idea.context}
                      </p>
                      {idea.source_url && (
                        <a
                          href={idea.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Source <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </CollapsibleSection>

              {/* Best Content */}
              <CollapsibleSection
                title="Best Existing Interviews/Talks"
                icon={<Mic className="w-4 h-4" />}
                isEmpty={!dossier.best_content?.length}
              >
                <div className="space-y-5">
                  {dossier.best_content?.map((content, index) => (
                    <div key={index} className="space-y-2">
                      <div className="flex items-start gap-2">
                        <span className="text-gray-400 dark:text-gray-500 mt-0.5">
                          <ContentTypeIcon type={content.type} />
                        </span>
                        <div className="flex-1">
                          <a
                            href={content.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-medium text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1"
                          >
                            {content.title}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <p className="text-xs text-gray-500 dark:text-gray-500 capitalize">
                            {content.type}
                          </p>
                        </div>
                      </div>
                      {content.key_moments?.length > 0 && (
                        <div className="ml-6 space-y-1.5">
                          {content.key_moments.map((moment, mIndex) => (
                            <div
                              key={mIndex}
                              className="flex items-start gap-2 text-sm"
                            >
                              {moment.timestamp && (
                                <span className="text-xs font-mono text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded flex-shrink-0">
                                  <Clock className="w-3 h-3 inline mr-1" />
                                  {moment.timestamp}
                                </span>
                              )}
                              <span className="text-gray-600 dark:text-gray-400">
                                {moment.description}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="ml-6 text-xs text-gray-500 dark:text-gray-500 italic">
                        {content.why_notable}
                      </p>
                    </div>
                  ))}
                </div>
              </CollapsibleSection>

              {/* Underappreciated Work */}
              <CollapsibleSection
                title="Recent Underappreciated Work"
                icon={<FileText className="w-4 h-4" />}
                isEmpty={!dossier.underappreciated_work?.length}
              >
                <div className="space-y-4">
                  {dossier.underappreciated_work?.map((work, index) => (
                    <div key={index} className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-gray-900 dark:text-white">
                          {work.title}
                        </p>
                        {work.url && (
                          <a
                            href={work.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {work.description}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500 italic">
                        Why underappreciated: {work.why_underappreciated}
                      </p>
                    </div>
                  ))}
                </div>
              </CollapsibleSection>

              {/* Potential Questions */}
              <CollapsibleSection
                title="5 Potential Questions (New Territory)"
                icon={<HelpCircle className="w-4 h-4" />}
                isEmpty={!dossier.potential_questions?.length}
              >
                <div className="space-y-4">
                  {dossier.potential_questions?.map((q, index) => (
                    <div key={index} className="space-y-1">
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        {index + 1}. {q.question}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500 italic">
                        {q.why_unlocks_new_territory}
                      </p>
                    </div>
                  ))}
                </div>
              </CollapsibleSection>

              {/* Differentiation */}
              <CollapsibleSection
                title="What Makes Them Different"
                icon={<Users className="w-4 h-4" />}
                isEmpty={!dossier.differentiation}
              >
                {dossier.differentiation && (
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-500 uppercase tracking-wide mb-1">
                        Obvious Choice
                      </p>
                      <p className="text-sm text-gray-900 dark:text-white">
                        {dossier.differentiation.obvious_choice}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-500 uppercase tracking-wide mb-1">
                        What Makes Them Different
                      </p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {dossier.differentiation.what_makes_them_different}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-500 uppercase tracking-wide mb-1">
                        Unique Angle
                      </p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {dossier.differentiation.unique_angle}
                      </p>
                    </div>
                  </div>
                )}
              </CollapsibleSection>
            </div>
          )}
        </div>

        {/* Footer */}
        {dossier && !isLoading && !isGenerating && (
          <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between flex-shrink-0 bg-gray-50 dark:bg-[#0D0D0D]">
            <p className="text-xs text-gray-500 dark:text-gray-500">
              Generated{" "}
              {dossier.generated_at
                ? new Date(dossier.generated_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "Unknown"}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRegenerate}
                disabled={isGenerating}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isGenerating ? "animate-spin" : ""}`} />
                Regenerate
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={copyToClipboard}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

// Helper function to format dossier as plain text
function formatDossierAsText(dossier: GuestResearchDossier, guestName: string): string {
  let text = `RESEARCH DOSSIER: ${guestName}\n`;
  text += `Generated: ${dossier.generated_at ? new Date(dossier.generated_at).toLocaleDateString() : "Unknown"}\n`;
  text += "=".repeat(50) + "\n\n";

  if (dossier.contrarian_ideas?.length) {
    text += "## 3 MOST INTERESTING/CONTRARIAN IDEAS\n\n";
    dossier.contrarian_ideas.forEach((idea, i) => {
      text += `${i + 1}. ${idea.idea}\n`;
      text += `   ${idea.context}\n`;
      if (idea.source_url) text += `   Source: ${idea.source_url}\n`;
      text += "\n";
    });
  }

  if (dossier.best_content?.length) {
    text += "## BEST EXISTING INTERVIEWS/TALKS\n\n";
    dossier.best_content.forEach((content) => {
      text += `* ${content.title} (${content.type})\n`;
      text += `  URL: ${content.url}\n`;
      if (content.key_moments?.length) {
        content.key_moments.forEach((moment) => {
          text += `  - ${moment.timestamp || "N/A"}: ${moment.description}\n`;
        });
      }
      text += `  Why notable: ${content.why_notable}\n\n`;
    });
  }

  if (dossier.underappreciated_work?.length) {
    text += "## RECENT UNDERAPPRECIATED WORK\n\n";
    dossier.underappreciated_work.forEach((work) => {
      text += `* ${work.title}\n`;
      text += `  ${work.description}\n`;
      if (work.url) text += `  URL: ${work.url}\n`;
      text += `  Why underappreciated: ${work.why_underappreciated}\n\n`;
    });
  }

  if (dossier.potential_questions?.length) {
    text += "## 5 POTENTIAL QUESTIONS (NEW TERRITORY)\n\n";
    dossier.potential_questions.forEach((q, i) => {
      text += `${i + 1}. ${q.question}\n`;
      text += `   Why: ${q.why_unlocks_new_territory}\n\n`;
    });
  }

  if (dossier.differentiation) {
    text += "## WHAT MAKES THEM DIFFERENT\n\n";
    text += `Obvious choice: ${dossier.differentiation.obvious_choice}\n`;
    text += `What makes them different: ${dossier.differentiation.what_makes_them_different}\n`;
    text += `Unique angle: ${dossier.differentiation.unique_angle}\n`;
  }

  return text;
}

export default GuestResearchModal;
