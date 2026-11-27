import { useState, useEffect } from "react";
import { flushSync } from "react-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Copy, CheckCircle2, X } from "lucide-react";
import { TweetPreviewBox } from "@/components/share/TweetPreviewBox";
import { toast } from "@/components/ui/use-toast";
import { useShare } from "@/hooks/useShare";
import { getUserInfo } from "@/utils/userStorage";
import { PodcastNomination, Podcast } from "@/interfaces/podcast";
import { generateDisplayName } from "@/utils/utils";

interface NominationShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nominee: PodcastNomination;
  podcast: Pick<Podcast, "id" | "name" | "slug" | "image_url">;
  onShare?: (platform: string) => void;
}

export function NominationShareModal({
  open,
  onOpenChange,
  nominee,
  podcast,
  onShare
}: NominationShareModalProps) {
  const [animatedVotes, setAnimatedVotes] = useState(nominee.votes_count || 0 - 1);

  // Get current logged-in user info
  const userInfo = getUserInfo();

  // Animate vote count when modal opens
  useEffect(() => {
    if (open) {
      const startValue = nominee.votes_count || 0 - 1;
      const endValue = nominee.votes_count || 0;
      const duration = 1500; // 1.5 seconds
      const startTime = Date.now();

      setAnimatedVotes(startValue);

      const animateCount = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        // Easing function for smooth animation
        const easeOutQuad = 1 - (1 - progress) * (1 - progress);
        
        const currentValue = Math.floor(startValue + (endValue - startValue) * easeOutQuad);
        setAnimatedVotes(currentValue);

        if (progress < 1) {
          requestAnimationFrame(animateCount);
        }
      };

      const timer = setTimeout(() => {
        requestAnimationFrame(animateCount);
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [open, nominee.votes_count]);

  const getShareUrl = () => {
    return typeof window !== "undefined" ?
      `${window.location.origin}/podcasts/${podcast.slug}/guests/${nominee.x_handle?.replace("@", "")}` :
      "";
  };

  const nomineeDisplayName = generateDisplayName(nominee.nominee);
  const nomineeHandle = nominee.x_handle ? `@${nominee.x_handle.replace("@", "")}` : nomineeDisplayName;

  const shareUrl = getShareUrl();

  // The default editable tweet message. It embeds the share URL inline because
  // TweetPreviewBox shows/edits the full message; the chokepoint hook appends the
  // URL itself, so the URL is stripped out before being handed to `useShare`.
  const defaultTweetMessage = `Just voted for ${nomineeHandle} to appear on ${podcast.name}! 🗳️\n\nJoin me in nominating your favorite guests: ${shareUrl}\n\nPowered by: @dlogosxyz`;

  // The current (possibly user-edited) tweet message, with the URL still embedded
  // for display in TweetPreviewBox.
  const [tweetMessage, setTweetMessage] = useState(defaultTweetMessage);

  // Keep the message in sync with the latest nominee/podcast/url while the user
  // hasn't edited it.
  useEffect(() => {
    setTweetMessage(defaultTweetMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultTweetMessage]);

  // The message handed to the chokepoint, with any embedded URL stripped (the
  // hook re-appends the canonical URL per platform).
  const messageWithoutUrl = tweetMessage.replace(/https?:\/\/[^\s]+/g, "").replace(/\n{3,}/g, "\n\n").trim();

  // Single share chokepoint — performs the action AND fires the share_v1 event
  // AND writes the durable nomination_shares row, all internally.
  const { share, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: podcast.id ?? "unknown",
      nomineeSlug: nominee.nominee?.slug ?? nominee.slug ?? undefined,
      nomineeXHandle: nominee.x_handle ?? "@unknown",
      podcastName: podcast.name ?? undefined,
      podcastSlug: podcast.slug ?? undefined,
      nomineeProfileId: nominee.nominee?.id ?? undefined,
      nomineeName: nomineeDisplayName,
      voteCount: nominee.votes_count ?? undefined,
    },
    surface: "nomination_share_modal",
    url: shareUrl,
    text: messageWithoutUrl,
  });

  const getTweetText = () => encodeURIComponent(tweetMessage);

  const handleTwitterShare = (updatedText?: string) => {
    // Persist the edited message synchronously so the hook reads the fresh text
    // (it sources `text` from the latest render).
    if (updatedText !== undefined && updatedText !== tweetMessage) {
      flushSync(() => setTweetMessage(updatedText));
    }
    void share("x");
    onShare?.("X (Twitter)");
  };

  const copyLinkToClipboard = () => {
    void share("copy_link");
    toast({
      title: "Link copied!",
      description: "Podcast link copied to clipboard",
    });
    onShare?.("Clipboard");
  };

  const handleFacebookShare = () => {
    void share("facebook");
    onShare?.("Facebook");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-[806px] max-h-[90vh] p-0 flex flex-col">
        <DialogHeader className="space-y-2 sm:space-y-3 p-4 sm:p-6 pb-2 sm:pb-3 flex-shrink-0">
          <DialogTitle className="text-xl sm:text-2xl font-bold text-center">
            🎉 Vote recorded!
          </DialogTitle>
          <DialogDescription className="text-center text-base sm:text-lg px-2">
            Thank you for your nomination! Share this on X to rally more support!
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto lg:overflow-y-visible px-4 sm:px-6 pb-4 sm:pb-6">
          <div className="space-y-4 sm:space-y-6">
          {/* Mobile-first layout: Nominee info first, then sharing options */}
          <div className="block lg:hidden space-y-4">
            {/* Nominee Info Card - Mobile */}
            <Card className="bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-950/30 dark:to-blue-950/30 border-purple-200/50 dark:border-purple-700/50">
              <CardContent className="p-3 sm:p-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  <Avatar className="w-12 h-12 sm:w-16 sm:h-16">
                    <AvatarImage src={nominee.nominee?.image_url} alt={nomineeDisplayName} />
                    <AvatarFallback className="text-sm sm:text-lg font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                      {nomineeDisplayName.split(" ").map((n: string) => n[0]).join("")}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg sm:text-xl font-bold truncate">{nomineeDisplayName}</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground truncate">
                      Nominated for {podcast.name}
                    </p>
                    <div className="flex items-center gap-2 sm:gap-3 mt-2">
                      <span className="text-xs sm:text-sm font-medium text-purple-600 dark:text-purple-400 transition-all duration-300">
                        {animatedVotes} {animatedVotes === 1 ? "vote" : "votes"}
                      </span>
                      {userInfo && userInfo.first_name && (
                        <div className="flex items-center gap-1 sm:gap-2">
                          <Avatar className="w-4 h-4 sm:w-5 sm:h-5">
                            <AvatarImage src={userInfo.image_url} alt={userInfo.first_name} />
                            <AvatarFallback className="text-[10px] sm:text-xs bg-gradient-to-br from-green-500 to-blue-600 text-white">
                              {userInfo.first_name[0]}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-[10px] sm:text-xs text-green-600 dark:text-green-400 font-medium">
                            +1 from {userInfo.first_name}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Tweet Preview - Mobile */}
            <div>
              <TweetPreviewBox 
                tweetText={getTweetText()} 
                onShare={handleTwitterShare}
                imageUrl={podcast.image_url}
              />
            </div>

            {/* Quick Share Buttons - Mobile */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button 
                variant="outline" 
                size="sm"
                className="flex items-center justify-center gap-1 p-3 sm:p-2 h-auto min-h-[44px]"
                onClick={() => handleTwitterShare()}
              >
                <div className="w-4 h-4">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </div>
                <span className="text-xs sm:text-sm">X</span>
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="flex items-center justify-center gap-1 p-3 sm:p-2 h-auto min-h-[44px]"
                onClick={handleFacebookShare}
              >
                <div className="w-4 h-4 text-blue-600">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                  </svg>
                </div>
                <span className="text-xs sm:text-sm">Facebook</span>
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="flex items-center justify-center gap-1 p-3 sm:p-2 h-auto min-h-[44px]"
                onClick={() => {
                  void share("whatsapp");
                  onShare?.("WhatsApp");
                }}
              >
                <div className="w-4 h-4 text-green-500">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </div>
                <span className="text-xs sm:text-sm">WhatsApp</span>
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="flex items-center justify-center gap-1 p-3 sm:p-2 h-auto min-h-[44px]"
                onClick={copyLinkToClipboard}
              >
                {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span className="text-xs sm:text-sm">Copy</span>
              </Button>
            </div>

            {/* Copy Link Section - Mobile */}
            <Card>
              <CardContent className="p-3 sm:p-4">
                <h4 className="font-medium mb-2 text-sm sm:text-base">Share link</h4>
                <div className="flex gap-2">
                  <div className="flex-1 bg-background border border-border rounded-md px-2 py-2 text-xs sm:text-sm text-muted-foreground truncate min-h-[36px] flex items-center">
                    {getShareUrl()}
                  </div>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={copyLinkToClipboard}
                    className="flex-shrink-0 min-h-[36px] px-3"
                  >
                    {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Desktop layout - hidden on mobile */}
          <div className="hidden lg:grid lg:grid-cols-2 gap-6">
            {/* Left Column - Tweet Preview */}
            <div>
              <TweetPreviewBox 
                tweetText={getTweetText()} 
                onShare={handleTwitterShare}
                imageUrl={podcast.image_url}
              />
            </div>

            {/* Right Column - Nominee Info + Other Options */}
            <div className="space-y-4">
              {/* Nominee Info Card */}
              <Card className="bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-950/30 dark:to-blue-950/30 border-purple-200/50 dark:border-purple-700/50">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <Avatar className="w-16 h-16">
                      <AvatarImage src={nominee.nominee?.image_url} alt={nomineeDisplayName} />
                      <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                        {nomineeDisplayName.split(" ").map((n: string) => n[0]).join("")}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <h3 className="text-xl font-bold">{nomineeDisplayName}</h3>
                      <p className="text-sm text-muted-foreground">
                        Nominated for {podcast.name}
                      </p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-sm font-medium text-purple-600 dark:text-purple-400 transition-all duration-300">
                          {animatedVotes} {animatedVotes === 1 ? "vote" : "votes"}
                        </span>
                        {userInfo && userInfo.first_name && (
                          <div className="flex items-center gap-2">
                            <Avatar className="w-5 h-5">
                              <AvatarImage src={userInfo.image_url} alt={userInfo.first_name} />
                              <AvatarFallback className="text-xs bg-gradient-to-br from-green-500 to-blue-600 text-white">
                                {userInfo.first_name[0]}
                              </AvatarFallback>
                            </Avatar>
                            <span className="text-xs text-green-600 dark:text-green-400 font-medium">
                              +1 from {userInfo.first_name}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Copy Link */}
              <Card>
                <CardContent className="p-4">
                  <h4 className="font-medium mb-3">Or copy the link</h4>
                  <div className="flex gap-2">
                    <div className="flex-1 bg-background border border-border rounded-md px-3 py-2 text-sm text-muted-foreground truncate">
                      {getShareUrl()}
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={copyLinkToClipboard}
                      className="flex-shrink-0"
                    >
                      {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Other Sharing Options - Collapsible */}
              <details className="text-sm">
                <summary className="font-medium cursor-pointer mb-2 text-muted-foreground hover:text-foreground transition-colors duration-200">
                  Other sharing options
                </summary>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <Button 
                    variant="outline" 
                    size="sm"
                    className="flex items-center justify-center gap-1 p-2"
                    onClick={() => handleTwitterShare()}
                  >
                    <div className="w-4 h-4">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                      </svg>
                    </div>
                    <span>X</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    className="flex items-center justify-center gap-1 p-2"
                    onClick={handleFacebookShare}
                  >
                    <div className="w-4 h-4 text-blue-600">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                        <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                      </svg>
                    </div>
                    <span>Facebook</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    className="flex items-center justify-center gap-1 p-2"
                    onClick={() => {
                      void share("whatsapp");
                      onShare?.("WhatsApp");
                    }}
                  >
                    <div className="w-4 h-4 text-green-500">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                        <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                      </svg>
                    </div>
                    <span>WhatsApp</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    className="flex items-center justify-center gap-1 p-2"
                    onClick={() => {
                      void share("telegram");
                      onShare?.("Telegram");
                    }}
                  >
                    <div className="w-4 h-4 text-blue-500">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                        <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                      </svg>
                    </div>
                    <span>Telegram</span>
                  </Button>
                </div>
              </details>
            </div>
          </div>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
} 
