import React, { useState, useEffect } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Copy, Share2, ExternalLink, Check } from "lucide-react";
import { PodcastNomination } from "@/interfaces/podcast";
import {
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
} from "@/utils/utils";
import { toast } from "@/components/ui/use-toast";
import { useShare } from "@/hooks/useShare";

interface NominatorCreditProps {
  guest: PodcastNomination;
  podcastSlug: string;
  className?: string;
}

export function NominatorCredit({ guest, podcastSlug, className = "" }: NominatorCreditProps) {
  // Create personal referral link with nominator tracking
  const [personalLink, setPersonalLink] = useState("");

  // Use the first voter as the nominator (since nominator field no longer exists)
  const nominator = guest.votes?.[0]?.voter;
  const nominatorName = nominator ? generateDisplayName(nominator) : "";

  useEffect(() => {
    if (typeof window !== "undefined" && nominator) {
      setPersonalLink(`${window.location.origin}/podcasts/${podcastSlug}/guests/${guest.x_handle?.replace("@", "")}?ref=${nominator?.x_handle}`);
    }
  }, [podcastSlug, guest.x_handle, nominator?.x_handle]);

  // Share the guest nomination through the chokepoint (referral link carries ?ref=).
  // Called unconditionally (above the early return) to keep hook order stable.
  const { share, copied, canNativeShare } = useShare({
    target: {
      kind: "guest",
      podcastId: "unknown",
      nomineeSlug: guest.slug ?? undefined,
      nomineeXHandle: guest.x_handle ?? "@unknown",
      podcastSlug,
      voteCount: guest.votes_count ?? undefined,
      inviteCode: nominator?.x_handle ?? undefined,
    },
    surface: "nominator_credit",
    url: personalLink,
    text: nominatorName ? `Check out this nomination I made: ${nominatorName} for the podcast! Support it here:` : undefined,
    title: nominatorName ? `Nomination by ${nominatorName}` : undefined,
  });

  if (!nominator) {
    return null;
  }

  const nominatorHandle = nominator.x_handle;

  const handleCopyLink = async () => {
    await share("copy_link");
    toast({ title: "Link copied!", description: "Personal referral link copied to clipboard" });
  };

  const handleShare = async () => {
    // Native sheet when available, else the X intent — the chokepoint does both.
    await share(canNativeShare ? "native" : "x");
    toast({ title: "Sharing nomination", description: "Thanks for spreading the word!" });
  };

  return (
    <Card className={`border border-border bg-background ${className}`}>
      <CardContent className="p-4 sm:p-6">
        <div className="flex items-start gap-4">
          {/* Nominator Avatar */}
          <Avatar className="w-12 h-12 lg:w-16 lg:h-16 border-2 border-border flex-shrink-0">
            <AvatarImage 
              src={getAvatarImageUrl(nominator?.image_url) || undefined} 
              alt={nominatorName} 
              className="object-cover" 
            />
            <AvatarFallback className="text-lg font-bold bg-primary text-primary-foreground">
              {getInitials(nominatorName)}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            {/* Nominated by header */}
            <div className="mb-3">
              <h3 className="text-lg lg:text-xl font-bold text-foreground mb-1">
                Nominated by
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-semibold text-foreground">
                  {nominatorName}
                </span>
                {nominatorHandle && (
                  <a 
                    href={`https://x.com/${nominatorHandle.replace("@", "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors font-medium"
                  >
                    {nominatorHandle.startsWith("@") ? nominatorHandle : `@${nominatorHandle}`}
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            {/* Why nominated - using the first vote's comment as why_nominated is no longer in the interface */}
            {guest.votes?.[0]?.comment && (
              <div className="mb-4">
                <p className="text-gray-700 dark:text-gray-300 italic leading-relaxed text-sm lg:text-base">
                  &ldquo;{guest.votes[0].comment}&rdquo;
                </p>
              </div>
            )}

            {/* Personal link and sharing */}
            <div className="space-y-3">
              {/* Copyable personal link */}
              <div className="bg-muted/50 rounded-lg p-3 border border-border">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm font-medium text-muted-foreground">
                    Your personal referral link:
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs lg:text-sm text-foreground bg-muted px-2 py-1 rounded font-mono break-all">
                    {personalLink}
                  </code>
                  <Button
                    onClick={handleCopyLink}
                    size="sm"
                    variant="outline"
                    className="flex-shrink-0"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-green-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>

              {/* One-tap share button */}
              <Button
                onClick={handleShare}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                <Share2 className="w-4 h-4 mr-2" />
                Share your nomination
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
