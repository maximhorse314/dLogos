"use client";

import * as React from "react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { CrowdsourceBase } from "@/components/common/CrowdsourceBase";
import { usePodcastMoments } from "@/hooks/usePodcastMoments";
import { captureEvent } from "@/utils/analytics";

interface CrowdsourceMomentsProps {
  podcastId: string;
  podcastTitle: string;
  className?: string;
  title?: string;
  description?: string;
  subtext?: string;
  onMomentSubmit?: () => void;
}

interface MediaSubmissionData {
  link: string;
  message: string;
  submitterName: string;
  submitterEmail: string;
}

export function CrowdsourceMoments(props: Readonly<CrowdsourceMomentsProps>) {
  const {
    podcastId,
    podcastTitle,
    className = "",
    title,
    description,
    subtext,
  } = props;
  const { userSignedIn, userInfo } = useAuthState();
  const [open, setOpen] = React.useState(false);
  const [showAuthDialog, setShowAuthDialog] = React.useState(false);
  const [formData, setFormData] = React.useState<MediaSubmissionData>({
    link: "",
    message: "",
    submitterName: "",
    submitterEmail: "",
  });

  const { isProcessing, createMoment, mutate: refetchMoments } = usePodcastMoments(podcastId);

  const validate = (formData: MediaSubmissionData) => {
    if (!formData.link.trim()) return "Please provide a link to submit.";
    if (!formData.submitterName.trim() || !formData.submitterEmail.trim())
      return "Please provide your name and email.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSignedIn || !userInfo) {
      setShowAuthDialog(true);
      return;
    }
    const error = validate(formData);
    if (error) {
      toast({ title: "Error", description: error, variant: "destructive" });
      return;
    }
    try {
      await createMoment({
        asset_url: formData.link,
        why_submitted: formData.message,
      });
      
      // Track successful moment submission
      captureEvent("podcast_v1:moment_submit_success", {
        podcast_id: podcastId,
        podcast_title: podcastTitle,
        moment_url: formData.link,
        has_message: !!formData.message.trim(),
        message_length: formData.message.trim().length,
        submitter_name: formData.submitterName,
        submitter_email: formData.submitterEmail,
        source: "crowdsource_moments",
        user_email: userInfo?.email || null,
        user_id: userInfo?.id || null
      });
      
      toast({ title: "Success!", description: "Submission sent for review." });
      setFormData({ link: "", message: "", submitterName: "", submitterEmail: "" });
      setOpen(false);
      refetchMoments();
      
      if (props.onMomentSubmit) {
        props.onMomentSubmit();
      }
    } catch (error) {
      // Track failed moment submission
      captureEvent("podcast_v1:moment_submit_fail", {
        podcast_id: podcastId,
        podcast_title: podcastTitle,
        moment_url: formData.link,
        has_message: !!formData.message.trim(),
        message_length: formData.message.trim().length,
        submitter_name: formData.submitterName,
        submitter_email: formData.submitterEmail,
        source: "crowdsource_moments",
        error: (error as Error).message,
        user_email: userInfo?.email || null,
        user_id: userInfo?.id || null
      });
      
      toast({
        title: "Error",
        description: `Failed to submit: ${(error as Error).message}`,
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <CrowdsourceBase
        open={open}
        setOpen={setOpen}
        formData={formData}
        setFormData={setFormData}
        isSubmitting={isProcessing}
        handleSubmit={handleSubmit}
        className={className}
        title={title}
        description={description}
        subtext={subtext}
      />
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={() => setShowAuthDialog(false)}
        allowEditEmail={true}
        title="Sign in to submit a moment"
        description="Please sign in or create an account to submit your favorite clip."
      />
    </>
  );
}
