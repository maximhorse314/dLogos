import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import Image from "next/image";
import { User, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { PodcastNomination } from "@/interfaces/podcast";
import { getFEAccessToken } from "@/utils/auth";
import { useAuthState } from "@/hooks/useAuthState";

interface PodcastNominationCommentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nomination: PodcastNomination;
  podcastName: string;
  podcastImageUrl?: string;
  onCommentSubmit?: (comment: string) => void;
  onSkip?: () => void;
}

export function PodcastNominationCommentModal({
  open,
  onOpenChange,
  nomination,
  podcastName,
  podcastImageUrl,
  onCommentSubmit,
  onSkip,
}: PodcastNominationCommentModalProps) {
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { userSignedIn, userInfo } = useAuthState();

  // Reset comment when modal opens/closes
  useEffect(() => {
    if (!open) {
      setComment("");
    }
  }, [open]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (open) {
      // Save current scroll position
      const scrollY = window.scrollY;

      // Calculate scrollbar width to prevent layout shift
      const scrollbarWidth =
        window.innerWidth - document.documentElement.clientWidth;

      // Prevent scrolling
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        // Restore scrolling
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";

        // Restore scroll position
        window.scrollTo(0, scrollY);
      };
    }
  }, [open]);

  // Handle ESC key to close modal
  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open) {
        onOpenChange(false);
      }
    };

    if (open) {
      document.addEventListener("keydown", handleEscKey);
    }

    return () => {
      document.removeEventListener("keydown", handleEscKey);
    };
  }, [open, onOpenChange]);

  const handleSubmitComment = async () => {
    if (!comment.trim()) {
      toast({
        variant: "destructive",
        title: "Comment Required",
        description: "Please add a comment before proceeding.",
      });
      return;
    }

    if (!userSignedIn || !userInfo) {
      toast({
        variant: "destructive",
        title: "Authentication Required",
        description: "You need to be logged in to add a comment.",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Get access token
      const accessToken = await getFEAccessToken();

      // Make API call to save comment
      const response = await fetch("/api/v2/podcast-nomination-votes/votes", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          podcast_id: nomination.podcast_id,
          x_handle: nomination.x_handle,
          comment: comment.trim()
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to save comment");
      }

      // Capture analytics event
      captureEvent("podcast_v1:comment_add", {
        podcast_id: nomination.podcast_id,
        podcast_name: podcastName,
        comment_length: comment.length,
        user_id: userInfo.id,
        user_email: userInfo.email,
        user_x_handle: userInfo.x_handle,
        nominee_x_handle: nomination.x_handle,
        nominee_name: `${nomination.nominee?.first_name || ""} ${nomination.nominee?.last_name || ""}`.trim() || null,
        source: "podcast_nomination_comment_modal",
        timestamp: new Date().toISOString(),
        podcast_slug: nomination.podcast?.slug || "",
      });

      // Call onCommentSubmit callback if provided (for any additional UI updates)
      if (onCommentSubmit) {
        onCommentSubmit(comment);
      }

      toast({
        title: "Comment Added!",
        description: "Thanks for sharing why this nomination matters to you.",
      });

      onOpenChange(false);
    } catch (error) {
      console.error("Error submitting comment:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to submit comment. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    // Capture analytics event for skip
    captureEvent("podcast_v1:comment_skip", {
      podcast_id: nomination.podcast_id,
      nominee_x_handle: nomination.x_handle,
      podcast_name: podcastName,
    });

    if (onSkip) {
      onSkip();
    }
    onOpenChange(false);
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40 transition-opacity"
        onClick={() => onOpenChange(false)}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 z-50 items-center justify-center p-4" onClick={() => onOpenChange(false)}>
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
            <div>
              <h2 className="text-xl font-bold text-foreground">
                Tell us why you voted!
              </h2>
              <p className="text-muted-foreground text-sm mt-1">
                Your comment adds depth and signals why this guest appearing on {podcastName} would be valuable.
                It could also be featured throughout the dLogos ecosystem.
              </p>
            </div>
            <button
              onClick={() => onOpenChange(false)}
              className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 ml-4"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Content */}
          <div className="p-6">
            <Card className="bg-card shadow-sm">
              <CardContent className="pt-6 relative">
                {/* Nominee and Podcast Images */}
                <div className="flex items-center justify-center mb-4">
                  {/* Nominee Image - Left with Yellow Shadow */}
                  <div className="relative">
                    <div className="absolute -inset-4 bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 rounded-full blur-lg opacity-75 transition duration-300 animate-pulse"></div>
                    <div className="relative bg-white p-2 rounded-full">
                      <div className="w-16 h-16 rounded-full overflow-hidden relative">
                        {nomination.nominee?.image_url ? (
                          <Image
                            src={nomination.nominee.image_url}
                            alt={
                              `${nomination.nominee?.first_name || ""} ${nomination.nominee?.last_name || ""}`.trim() ||
                              nomination.x_handle || "Nominee"
                            }
                            fill
                            className="object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                            <User className="h-6 w-6 text-gray-400" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* dLogos connector */}
                  <div className="mx-4 w-6 h-6 flex items-center justify-center">
                    <Image
                      src="/images/dLogos_gold.svg"
                      alt="dLogos"
                      width={24}
                      height={24}
                    />
                  </div>

                  {/* Podcast Image - Right with Purple Shadow */}
                  <div className="relative">
                    <div className="absolute -inset-4 bg-gradient-to-r from-purple-400 to-blue-500 rounded-2xl blur-lg opacity-75 transition duration-300 animate-pulse"></div>
                    <div className="relative bg-white p-2 rounded-2xl">
                      <div className="w-16 h-16 rounded-xl overflow-hidden relative">
                        {podcastImageUrl ? (
                          <Image
                            src={podcastImageUrl}
                            alt={podcastName}
                            fill
                            className="object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                            <User className="h-6 w-6 text-gray-400" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <h2 className="text-lg text-center text-gray-500 dark:text-gray-400 font-semibold mb-4">
                  {`${nomination.nominee?.first_name || ""} ${nomination.nominee?.last_name || ""}`.trim() ||
                    nomination.x_handle}{" "}
                  on {podcastName}
                </h2>

                <Textarea
                  placeholder={`Share why you voted for ${nomination.x_handle}. What questions or topics would you want them to discuss? Why would this make for a great dialogue?`}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="min-h-[120px]"
                />
              </CardContent>

              <CardFooter className="flex flex-col space-y-4">
                <Button
                  onClick={handleSubmitComment}
                  disabled={isSubmitting}
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white"
                >
                  {isSubmitting ? "Adding your voice..." : "Add your voice"}
                </Button>

                <Button
                  variant="ghost"
                  onClick={handleSkip}
                  className="w-full text-gray-500 hover:text-gray-700"
                >
                  Skip for now
                </Button>
              </CardFooter>
            </Card>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Sheet */}
      <div className="sm:hidden fixed inset-x-0 bottom-0 z-50 bg-white dark:bg-gray-800 rounded-t-2xl shadow-2xl animate-in slide-in-from-bottom duration-300">
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-2">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full"></div>
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-4">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Tell us why you voted!
            </h2>
            <p className="text-muted-foreground text-sm">
              Your comment adds depth and signals why this guest appearing on {podcastName} would be valuable.
              It could also be featured throughout the dLogos ecosystem.
            </p>
          </div>
          <button
            onClick={() => onOpenChange(false)}
            className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 ml-4"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="px-4 pb-8 pt-2 max-h-[75vh] overflow-y-auto">
          {/* Nominee and Podcast Images */}
          <div className="flex items-center justify-center mb-6 py-6">
            {/* Nominee Image - Left with Yellow Shadow */}
            <div className="relative">
              <div className="absolute -inset-3 bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 rounded-full blur-md opacity-75 transition duration-300 animate-pulse"></div>
              <div className="relative bg-white p-1.5 rounded-full">
                <div className="w-12 h-12 rounded-full overflow-hidden relative">
                  {nomination.nominee?.image_url ? (
                    <Image
                      src={nomination.nominee.image_url}
                            alt={
                              `${nomination.nominee?.first_name || ""} ${nomination.nominee?.last_name || ""}`.trim() ||
                              nomination.x_handle || "Nominee"
                            }
                            fill
                            className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                      <User className="h-4 w-4 text-gray-400" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* dLogos connector */}
            <div className="mx-3 w-5 h-5 flex items-center justify-center">
              <Image
                src="/images/dLogos_gold.svg"
                alt="dLogos"
                width={20}
                height={20}
              />
            </div>

            {/* Podcast Image - Right with Purple Shadow */}
            <div className="relative">
              <div className="absolute -inset-3 bg-gradient-to-r from-purple-400 to-blue-500 rounded-2xl blur-md opacity-75 transition duration-300 animate-pulse"></div>
              <div className="relative bg-white p-1.5 rounded-2xl">
                <div className="w-12 h-12 rounded-xl overflow-hidden relative">
                  {podcastImageUrl ? (
                    <Image
                      src={podcastImageUrl}
                      alt={podcastName}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                      <User className="h-4 w-4 text-gray-400" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <h2 className="text-base text-center text-gray-500 dark:text-gray-400 font-semibold mb-4">
            {`${nomination.nominee?.first_name || ""} ${nomination.nominee?.last_name || ""}`.trim() ||
              nomination.x_handle}{" "}
            on {podcastName}
          </h2>

          <Textarea
            placeholder={`Share why you voted for ${nomination.x_handle}. What questions or topics would you want them to discuss? Why would this make for a great dialogue?`}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="min-h-[100px] mb-6 sm:border-input border-gray-300 dark:border-gray-500 focus-visible:border-purple-500 dark:focus-visible:border-purple-500"
          />

          <div className="flex flex-col space-y-3">
            <Button
              onClick={handleSubmitComment}
              disabled={isSubmitting}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white"
            >
              {isSubmitting ? "Adding your voice..." : "Add your voice"}
            </Button>

            <Button
              variant="ghost"
              onClick={handleSkip}
              className="w-full text-gray-500 hover:text-gray-700"
            >
              Skip for now
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
