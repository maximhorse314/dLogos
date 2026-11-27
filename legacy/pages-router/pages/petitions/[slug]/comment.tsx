"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ReloadIcon } from "@radix-ui/react-icons";
import { User, Info, ChevronLeft } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { useSignatureData } from "@/hooks/useSignatureData";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { ProgressSteps } from "@/components/petition/ProgressSteps";
import type { Petition } from "@/interfaces/petition";
import { getFEAccessToken } from "@/utils/auth";
import { frontendAuthService } from "@/services/frontendAuthService";

export default function CommentPage() {
  const params = useParams();
  const router = useRouter();
  // Non-null assertion, not a real null-safety pass: `useSearchParams()` is typed
  // `URLSearchParams | null` once an `app/` directory exists, which breaks this
  // Pages-Router page's typecheck even though the value is never null at runtime
  // here. This page is deprecated — the fix is scoped to "keeps `tsc` green",
  // nothing more.
  const searchParams = useSearchParams()!;
  const petitionSlug = params?.slug as string;
  const hasPledged = searchParams.get("pledged") === "true";
  const { signatureData, hasSigned, isLoading: signatureLoading } = useSignatureData(petitionSlug);

  // Helper function to get the appropriate redirect path
  const getRedirectPath = () => {
    return hasPledged ? `/petitions/${petitionSlug}/share-pledge` : `/petitions/${petitionSlug}/share`;
  };
  
  const [comment, setComment] = useState(signatureData?.comment || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [petition, setPetition] = useState<Petition | null>(null);
  const [isLoadingPetition, setIsLoadingPetition] = useState(true);
  const [petitionError, setPetitionError] = useState<string | null>(null);
  const { userInfo, isLoaded: isAuthLoaded } = useAuthState();
  const supabase = frontendAuthService.getClient();

  // Fetch only the petition data thats needed
  useEffect(() => {
    if (!petitionSlug) return;

    const fetchPetition = async () => {
      setIsLoadingPetition(true);
      setPetitionError(null);

      try {
        const { data, error } = await supabase
          .from("petitions")
          .select(`
            id,
            title,
            status,
            petition_speakers (
              id,
              name,
              image_url
            )
          `)
          .eq("slug", petitionSlug)
          .is("deleted_at", null)
          .single();

        if (error) {
          console.error("Error fetching petition:", error);
          setPetitionError("Failed to load petition");
          return;
        }

        if (!data) {
          setPetitionError("Petition not found");
          return;
        }

        // Map the data to match Petition interface structure
        setPetition({
          id: data.id,
          title: data.title,
          status: data.status,
          speakers: data.petition_speakers || [],
          // Add required fields with default values
          slug: petitionSlug,
          description: "",
          image_url: "",
          current_amount: 0,
          goal_amount: 0,
          creator_id: "",
          created_at: "",
          updated_at: "",
        } as Petition);
      } catch (err) {
        console.error("Error fetching petition:", err);
        setPetitionError("Failed to load petition");
      } finally {
        setIsLoadingPetition(false);
      }
    };

    fetchPetition();
  }, [petitionSlug]);

  useEffect(() => {
    // Early returns to prevent unnecessary operations
    if (!petitionSlug || !isAuthLoaded || signatureLoading) return;

    if (!userInfo) {
      router.push(`/petitions/${petitionSlug}`);
      return;
    }

    if (!hasSigned) {
      router.push(`/petitions/${petitionSlug}`);
      return;
    }

    // Update comment from signature data when it becomes available
    if (signatureData?.comment && !comment) {
      setComment(signatureData.comment);
    }
  }, [petitionSlug, hasSigned, userInfo, signatureLoading, isAuthLoaded, router, signatureData?.comment, comment]);

  // Handle loading state
  if (isLoadingPetition || signatureLoading || !isAuthLoaded) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
        <p className="text-lg">Loading...</p>
      </div>
    );
  }

  // If error or no petition, show error
  if (petitionError || !petition) {
    return (
      <div className="max-w-3xl mx-auto text-center py-16 bg-card rounded-lg border border-border">
        <h2 className="text-2xl font-bold text-red-500 mb-4">
          {petitionError || "Failed to load petition"}
        </h2>
        <p className="text-muted-foreground mb-6">
          There was an error loading this petition.
        </p>
        <Button onClick={() => router.push("/petitions")}>
          Return to all petitions
        </Button>
      </div>
    );
  }

  const handleSubmitComment = async () => {
    if (!comment.trim()) {
      toast({
        title: "Empty comment",
        description: "Please enter a comment or skip this step.",
        variant: "destructive"
      });
      return;
    }

    if (comment.trim() === signatureData?.comment) {
      toast({
        title: "No changes",
        description: "Your comment is the same as your previous comment.",
        variant: "default"
      });

      router.push(getRedirectPath());
      return;
    }

    setIsSubmitting(true);

    try {
      if (!signatureData) {
        console.error("[DEBUG] No matching signature found for current user");
        toast({
          title: "Error",
          description: "Unable to find your signature. Please try again later.",
          variant: "destructive"
        });
        return;
      }

      const requestPayload = {
        comment: comment.trim(),
        signature_id: signatureData.id
      };

      const accessToken = await getFEAccessToken();

      const response = await fetch(`/api/v2/petitions/${petitionSlug}/signatures/${userInfo?.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`
        },
        body: JSON.stringify(requestPayload),
      });

      const data = await response.json();

      if (data.success) {
        captureEvent("petition_v1:comment_add", { petition_slug: petitionSlug });

        toast({
          title: "Comment added!",
          description: "Your comment has been added to the petition.",
        });

        router.push(getRedirectPath());
      } else {
        console.error("[DEBUG] API error:", data.error);
        throw new Error(data.message || data.error || "Failed to add comment");
      }
    } catch (err) {
      console.error("[DEBUG] Error adding comment:", err);
      console.error("[DEBUG] Error details:", JSON.stringify(err, null, 2));
      toast({
        title: "Failed to add comment",
        description: "There was an error adding your comment. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    router.push(getRedirectPath());
  };

  return (
    <TooltipProvider>
      <div className="max-w-3xl mx-auto py-2 px-4">
        {/* Progress Steps with Back Button */}
        <div className="relative mb-8">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(petition?.status === "crowdfunding" ? `/petitions/${petitionSlug}/pledge` : `/petitions/${petitionSlug}`)}
            className="absolute -left-4 top-1/2 -translate-y-1/2 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors z-10"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </Button>
          <ProgressSteps currentStep={2} />
        </div>

        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-2xl md:text-3xl font-bold mb-6">Tell us why you&apos;d love to see this dialogue happen!</h1>
          <p className="text-muted-foreground">Why does this conversation matter to you? Your comment adds depth and signals to others why this dialogue is worth having.</p>
        </div>

      {/* Comment Card */}
      <Card className="mb-6 bg-card shadow-sm">
        <CardContent className="pt-6 relative">
          {/* Speaker Photos */}
          {petition?.speakers && petition.speakers.length > 0 && (
            <div className="flex items-center justify-center mb-4">
              {petition.speakers.map((speaker, index) => (
                <>
                  <div key={speaker.id || index} className="w-16 h-16 rounded-full overflow-hidden relative border-2">
                    {speaker.image_url ? (
                      <Image
                        src={speaker.image_url}
                        alt={speaker.name || ""}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                        <User className="h-6 w-6 text-gray-400" />
                      </div>
                    )}
                  </div>
                  {index < (petition.speakers?.length || 0) - 1 && (
                    <div className="mx-4 w-6 h-6 flex items-center justify-center">
                      <Image
                        src="/images/dLogos_gold.svg"
                        alt="dLogos"
                        width={24}
                        height={24}
                      />
                    </div>
                  )}
                </>
              ))}
            </div>
          )}
          
          <h2 className="text-lg text-center text-gray-500 dark:text-gray-400 font-semibold mb-4">{petition?.title}</h2>
          <Textarea
            placeholder="Share why you are excited to see this conversation. What inspires you to support this petition?"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="min-h-[120px]"
          />
        </CardContent>
        <CardFooter className="flex flex-col space-y-4">
          <div className="flex items-center justify-center gap-3 w-full">
            <Button
              onClick={handleSubmitComment}
              disabled={isSubmitting}
              className="flex-1 bg-purple-600 hover:bg-purple-700 text-white py-6"
            >
              {isSubmitting ? (
                <>
                  <ReloadIcon className="mr-2 h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Add your voice"
              )}
            </Button>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Info className="h-5 w-5 text-muted-foreground hover:text-foreground cursor-help flex-shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-xs">
                <p className="text-sm leading-relaxed">
                  This will be added to your official signature<br />
                  on the petition page. dLogos features<br />
                  the most thoughtful comments!
                </p>
              </TooltipContent>
            </Tooltip>
          </div>
          <Button
            variant="ghost"
            onClick={handleSkip}
            className="w-full text-muted-foreground hover:text-foreground"
          >
            Skip for now
          </Button>
        </CardFooter>
      </Card>
    </div>
    </TooltipProvider>
  );
} 
