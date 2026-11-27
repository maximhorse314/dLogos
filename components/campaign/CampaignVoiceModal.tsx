"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  X,
  Video,
  MessageSquare,
  Upload,
  Circle,
  Square,
  RotateCcw,
  Check,
  Loader2,
  RefreshCw,
  Mic,
  ChevronLeft,
  Play,
  Trash2,
  Pencil,
} from "lucide-react";
import MuxPlayer from "@mux/mux-player-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/components/ui/use-toast";
import { useVideoRecorder } from "@/hooks/useVideoRecorder";
import { useMuxVideoUpload } from "@/hooks/useMuxVideoUpload";
import { CampaignProgressStepsCompact } from "./CampaignProgressSteps";
import type { CampaignFlowStep } from "@/interfaces/campaign";

interface CampaignVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  onComplete: () => void;
  onStepClick?: (step: CampaignFlowStep) => void;
  firstName: string;
  campaignTitle: string;
  campaignSlug: string;
  signatureId?: string;
  supporterCount: number;
  heroImageUrl?: string;
}

type VoiceMode = "select" | "record" | "upload" | "comment" | "preview" | "view" | "edit-comment";

interface ExistingVoice {
  comment: string | null;
  video: {
    id: string;
    mux_playback_id: string | null;
    status: string;
    moderation_status: string;
    duration_seconds: number | null;
    thumbnail_url: string | null;
    created_at: string;
  } | null;
}

export function CampaignVoiceModal({
  isOpen,
  onClose,
  onBack,
  onComplete,
  onStepClick,
  firstName,
  campaignTitle,
  campaignSlug,
  signatureId,
  heroImageUrl,
}: CampaignVoiceModalProps) {
  const [mode, setMode] = useState<VoiceMode>("select");
  const [comment, setComment] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [existingVoice, setExistingVoice] = useState<ExistingVoice | null>(null);
  const [isLoadingVoice, setIsLoadingVoice] = useState(false);
  const [isDeletingVideo, setIsDeletingVideo] = useState(false);
  const [isDeletingComment, setIsDeletingComment] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Video recorder hook
  const {
    status: recorderStatus,
    recordedBlob,
    recordedUrl,
    duration,
    error: recorderError,
    requestPermission,
    startRecording,
    stopRecording,
    resetRecording,
    switchCamera,
    previewRef,
    playbackRef,
  } = useVideoRecorder({
    maxDuration: 60,
    onRecordingComplete: () => {
      setMode("preview");
    },
    onError: (err) => {
      toast({
        title: "Recording error",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  // MUX upload hook
  const {
    status: uploadStatus,
    progress: uploadProgress,
    upload: uploadToMux,
    reset: resetUpload,
    error: uploadError,
  } = useMuxVideoUpload({
    campaignSlug,
    signatureId,
    onUploadComplete: () => {
      toast({
        title: "Video received!",
        description: "Your video will be reviewed by the dLogos team and, if accepted, added to the campaign page.",
      });
      onComplete();
    },
    onError: (err) => {
      toast({
        title: "Upload failed",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  // Request camera permission when entering record mode
  useEffect(() => {
    if (mode === "record" && recorderStatus === "idle") {
      requestPermission();
    }
  }, [mode, recorderStatus, requestPermission]);

  // Fetch existing voice submission on mount
  const fetchExistingVoice = useCallback(async () => {
    if (!signatureId || !campaignSlug) return;

    setIsLoadingVoice(true);
    setExistingVoice(null);
    setMode("select");

    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/signatures/${signatureId}/voice`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.data) {
          const voiceData = data.data as ExistingVoice;
          if (voiceData.comment || voiceData.video) {
            setExistingVoice(voiceData);
            setMode("view");
            if (voiceData.comment) {
              setComment(voiceData.comment);
            }
          }
        }
      }
    } catch (error) {
      // Silently fail - user can still add new voice
    } finally {
      setIsLoadingVoice(false);
    }
  }, [signatureId, campaignSlug]);

  // Fetch existing voice on mount
  useEffect(() => {
    if (isOpen && signatureId) {
      fetchExistingVoice();
    }
  }, [isOpen, signatureId, fetchExistingVoice]);

  // Delete video handler
  const handleDeleteVideo = async () => {
    if (!existingVoice?.video?.id) return;

    setIsDeletingVideo(true);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/videos/${existingVoice.video.id}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signature_id: signatureId }),
        }
      );

      if (response.ok) {
        toast({
          title: "Video deleted",
          description: "Your video has been removed.",
        });
        // Update state - remove video but keep comment if exists
        setExistingVoice(prev => prev ? { ...prev, video: null } : null);
        // If no comment either, go back to select mode
        if (!existingVoice.comment) {
          setMode("select");
        }
      } else {
        throw new Error("Failed to delete video");
      }
    } catch (error) {
      toast({
        title: "Delete failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setIsDeletingVideo(false);
    }
  };

  // Delete comment handler
  const handleDeleteComment = async () => {
    if (!signatureId) return;

    setIsDeletingComment(true);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/signatures/${signatureId}/comment`,
        { method: "DELETE" }
      );

      if (response.ok) {
        toast({
          title: "Comment deleted",
          description: "Your comment has been removed.",
        });
        // Update state - remove comment but keep video if exists
        setExistingVoice(prev => prev ? { ...prev, comment: null } : null);
        setComment("");
        // If no video either, go back to select mode
        if (!existingVoice?.video) {
          setMode("select");
        }
      } else {
        throw new Error("Failed to delete comment");
      }
    } catch (error) {
      toast({
        title: "Delete failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setIsDeletingComment(false);
    }
  };

  // Format duration as MM:SS
  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleStartRecord = () => {
    setMode("record");
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("video/")) {
        toast({
          title: "Invalid file type",
          description: "Please select a video file",
          variant: "destructive",
        });
        return;
      }
      if (file.size > 100 * 1024 * 1024) {
        toast({
          title: "File too large",
          description: "Please select a video under 100MB",
          variant: "destructive",
        });
        return;
      }
      setUploadedFile(file);
      setMode("upload");
    }
  };

  const handleCommentMode = () => {
    setMode("comment");
  };

  const handleSubmitComment = async () => {
    if (!comment.trim()) {
      toast({
        title: "Comment required",
        description: "Please enter a comment",
        variant: "destructive",
      });
      return;
    }

    setIsSubmittingComment(true);

    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/signatures/${signatureId}/comment`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ comment: comment.trim() }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to submit comment");
      }

      toast({
        title: "Comment added!",
        description: "Thank you for sharing your voice.",
      });
      onComplete();
    } catch (err) {
      toast({
        title: "Failed to submit",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleUploadVideo = async () => {
    const videoToUpload = recordedBlob || uploadedFile;
    if (!videoToUpload) return;
    await uploadToMux(videoToUpload);
  };

  const handleRetake = () => {
    resetRecording();
    resetUpload();
    setUploadedFile(null);
    setMode("record");
  };

  const handleBack = () => {
    resetRecording();
    resetUpload();
    setUploadedFile(null);
    setMode("select");
  };

  const handleClose = () => {
    resetRecording();
    resetUpload();
    setMode("select");
    setExistingVoice(null);
    setComment("");
    onClose();
  };

  const handleBackNav = () => {
    resetRecording();
    resetUpload();
    setMode("select");
    onBack?.();
  };

  const handleSkip = () => {
    onComplete();
  };

  const handleEditComment = () => {
    setMode("edit-comment");
  };

  const handleUpdateComment = async () => {
    if (!comment.trim()) {
      toast({
        title: "Comment required",
        description: "Please enter a comment",
        variant: "destructive",
      });
      return;
    }

    setIsSubmittingComment(true);

    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/signatures/${signatureId}/comment`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ comment: comment.trim() }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to update comment");
      }

      toast({
        title: "Comment updated!",
        description: "Your comment has been saved.",
      });
      // Update existing voice state
      setExistingVoice(prev => prev ? { ...prev, comment: comment.trim() } : null);
      setMode("view");
    } catch (err) {
      toast({
        title: "Failed to update",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleAddNewVoice = () => {
    setMode("select");
  };

  const handleReplaceVideo = () => {
    // Go to select mode to record or upload new video
    // Old video will remain until new one is uploaded
    setMode("select");
  };

  if (!isOpen) return null;

  // Render video recording view
  const renderRecordingView = () => (
    <div className="flex flex-col h-full">
      <div className="flex-1 relative bg-black rounded-2xl overflow-hidden mx-4 my-4">
        {recorderStatus === "requesting_permission" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center text-white">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2" />
              <p>Requesting camera access...</p>
            </div>
          </div>
        )}

        {recorderStatus === "error" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center text-white p-4">
              <p className="text-red-400 mb-2">
                {recorderError?.message || "Camera access denied"}
              </p>
              <button
                onClick={requestPermission}
                className="px-4 py-2 rounded-lg border border-white text-white hover:bg-white/10 transition-colors"
              >
                Try Again
              </button>
            </div>
          </div>
        )}

        <video
          ref={previewRef}
          autoPlay
          muted
          playsInline
          className="w-full h-full object-cover"
          style={{
            transform: "scaleX(-1)",
            display:
              recorderStatus === "ready" || recorderStatus === "recording"
                ? "block"
                : "none",
          }}
        />

        {recorderStatus === "recording" && (
          <div className="absolute top-4 left-4 flex items-center gap-2 bg-red-500 text-white px-3 py-1 rounded-full">
            <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
            <span className="text-sm font-medium">
              {formatDuration(duration)}
            </span>
          </div>
        )}

        {(recorderStatus === "ready" || recorderStatus === "recording") && (
          <div className="absolute top-4 right-4 bg-black/50 text-white px-3 py-1 rounded-full text-sm">
            Max 1:00
          </div>
        )}

        {(recorderStatus === "ready" || recorderStatus === "recording") && (
          <div className="absolute bottom-0 inset-x-0 p-6 bg-gradient-to-t from-black/80">
            <div className="flex items-center justify-center gap-8">
              <button
                onClick={handleBack}
                className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition-colors"
              >
                <X className="w-6 h-6 text-white" />
              </button>

              <button
                onClick={
                  recorderStatus === "recording"
                    ? stopRecording
                    : startRecording
                }
                className={`w-20 h-20 rounded-full border-4 border-white flex items-center justify-center transition-all ${
                  recorderStatus === "recording"
                    ? "bg-red-500"
                    : "bg-red-500 hover:bg-red-600"
                }`}
              >
                {recorderStatus === "recording" ? (
                  <Square className="w-8 h-8 text-white fill-white" />
                ) : (
                  <Circle className="w-8 h-8 text-white fill-white" />
                )}
              </button>

              <button
                onClick={switchCamera}
                className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition-colors"
              >
                <RotateCcw className="w-6 h-6 text-white" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Render video preview view
  const renderPreviewView = () => {
    const videoSrc = recordedUrl || (uploadedFile ? URL.createObjectURL(uploadedFile) : null);
    const isUploading = uploadStatus === "uploading" || uploadStatus === "processing";

    return (
      <div className="flex flex-col h-full px-4 py-6">
        <h3 className="font-author text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Review your video
        </h3>

        <div className="relative bg-black rounded-2xl overflow-hidden mb-4 aspect-video">
          <video
            ref={playbackRef}
            src={videoSrc || undefined}
            controls
            playsInline
            className="w-full h-full object-cover"
          />
        </div>

        {isUploading && (
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <span className="font-dm-sans text-sm text-gray-500 dark:text-gray-400">
                {uploadStatus === "uploading" ? "Uploading..." : "Processing..."}
              </span>
              <span className="font-dm-sans text-sm font-medium text-gray-900 dark:text-white">
                {uploadProgress}%
              </span>
            </div>
            <Progress value={uploadProgress} className="h-2" />
          </div>
        )}

        {uploadError && (
          <p className="text-sm text-red-500 mb-4">{uploadError.message}</p>
        )}

        <div className="space-y-3 mt-auto">
          <Button
            onClick={handleUploadVideo}
            disabled={isUploading}
            size="lg"
            className="w-full h-12 rounded-xl"
          >
            {isUploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {uploadStatus === "uploading" ? "Uploading..." : "Processing..."}
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Submit Video
              </>
            )}
          </Button>

          <Button
            onClick={handleRetake}
            disabled={isUploading}
            variant="ghost"
            className="w-full h-10 text-sm"
          >
            <RefreshCw className="w-4 h-4" />
            {recordedBlob ? "Record Again" : "Choose Different File"}
          </Button>
        </div>
      </div>
    );
  };

  // Render comment view
  const renderCommentView = () => (
    <div className="flex flex-col h-full px-4 py-6">
      <h3 className="font-author text-lg font-semibold text-gray-900 dark:text-white mb-2">
        Share why you signed
      </h3>
      <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mb-4">
        Your comment will appear on the campaign page.
      </p>

      <Textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="I signed because..."
        className="flex-1 min-h-[200px] resize-none text-base"
        maxLength={500}
        disabled={isSubmittingComment}
      />

      <p className="font-dm-sans text-xs text-gray-400 mt-2 mb-4">
        {comment.length}/500 characters
      </p>

      <div className="space-y-3">
        <Button
          onClick={handleSubmitComment}
          disabled={isSubmittingComment || !comment.trim()}
          size="lg"
          className="w-full h-12 rounded-xl"
        >
          {isSubmittingComment ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Submitting...
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              Submit Comment
            </>
          )}
        </Button>

        <Button
          onClick={handleBack}
          disabled={isSubmittingComment}
          variant="ghost"
          className="w-full h-10 text-sm"
        >
          Back
        </Button>
      </div>
    </div>
  );

  // Render file upload view
  const renderUploadView = () => {
    if (uploadedFile) {
      return renderPreviewView();
    }
    return null;
  };

  // Render existing voice view
  const renderExistingVoiceView = () => {
    const hasPlaybackId = existingVoice?.video?.mux_playback_id;
    const hasComment = existingVoice?.comment;
    const videoStatus = existingVoice?.video?.status;
    const moderationStatus = existingVoice?.video?.moderation_status;

    // Check if video is still processing
    const isVideoProcessing = videoStatus === "pending" || videoStatus === "processing";
    const isVideoRejected = moderationStatus === "rejected";
    const isVideoPending = moderationStatus === "pending";

    // Only consider a video to exist if it has a playback_id OR is actively processing with "processing" status
    // This prevents showing "processing" for stale/abandoned video records with just "pending" status
    const hasVideo = hasPlaybackId || (existingVoice?.video?.id && videoStatus === "processing");

    return (
      <div className="flex flex-col h-full px-4 py-6">
        <div className="w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-6">
          <Check className="w-6 h-6 text-green-600 dark:text-green-400" />
        </div>

        <h2 className="font-author text-xl font-semibold text-gray-900 dark:text-white mb-2">
          Add your voice
        </h2>
        <p className="font-dm-sans text-gray-500 dark:text-gray-400 mb-6">
          {firstName}, you&apos;ve already shared your voice for this campaign.
        </p>

        {/* Existing Video */}
        {hasVideo && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-author text-sm font-medium text-gray-700 dark:text-gray-300">
                Your Video
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleReplaceVideo}
                  className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
                  disabled={isDeletingVideo}
                >
                  <RefreshCw className="w-3 h-3" />
                  Replace
                </button>
                <button
                  onClick={handleDeleteVideo}
                  className="text-xs text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                  disabled={isDeletingVideo}
                >
                  {isDeletingVideo ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  Delete
                </button>
              </div>
            </div>

            {isVideoProcessing || !hasPlaybackId ? (
              <div className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 text-center">
                <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-purple-600" />
                <p className="font-dm-sans text-sm text-gray-600 dark:text-gray-400">
                  Your video is being processed...
                </p>
              </div>
            ) : isVideoRejected ? (
              <div className="bg-red-50 dark:bg-red-900/20 rounded-lg p-4 text-center">
                <p className="font-dm-sans text-sm text-red-600 dark:text-red-400">
                  This video was not approved. You can upload a new one.
                </p>
              </div>
            ) : (
              <div className="relative rounded-lg overflow-hidden bg-black aspect-video">
                <MuxPlayer
                  playbackId={existingVoice.video!.mux_playback_id!}
                  accentColor="#9333EA"
                  style={{ width: "100%", height: "100%" }}
                />
                {isVideoPending && (
                  <div className="absolute top-2 left-2 bg-yellow-500 text-white text-xs px-2 py-1 rounded">
                    Pending review
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Existing Comment */}
        {hasComment && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-author text-sm font-medium text-gray-700 dark:text-gray-300">
                Your Comment
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleEditComment}
                  className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
                  disabled={isDeletingComment}
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
                <button
                  onClick={handleDeleteComment}
                  className="text-xs text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                  disabled={isDeletingComment}
                >
                  {isDeletingComment ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  Delete
                </button>
              </div>
            </div>
            <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4">
              <p className="font-dm-sans text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                &ldquo;{existingVoice.comment}&rdquo;
              </p>
            </div>
          </div>
        )}

        {/* Add more content buttons */}
        {(!hasVideo || !hasComment) && (
          <div className="mb-6">
            <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mb-3">
              Want to add more?
            </p>
            <div className="flex gap-2">
              {!hasVideo && (
                <Button
                  onClick={handleAddNewVoice}
                  variant="outline"
                  size="sm"
                  className="flex-1"
                >
                  <Video className="w-4 h-4" />
                  Add Video
                </Button>
              )}
              {!hasComment && (
                <Button
                  onClick={() => setMode("comment")}
                  variant="outline"
                  size="sm"
                  className="flex-1"
                >
                  <MessageSquare className="w-4 h-4" />
                  Add Comment
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Back to campaign button */}
        <div className="mt-auto">
          <button
            onClick={onComplete}
            className="w-full h-10 text-sm text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400 transition-colors"
          >
            Back to campaign
          </button>
        </div>
      </div>
    );
  };

  // Render edit comment view
  const renderEditCommentView = () => (
    <div className="flex flex-col h-full px-4 py-6">
      <h3 className="font-author text-lg font-semibold text-gray-900 dark:text-white mb-2">
        Edit your comment
      </h3>
      <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mb-4">
        Update why this campaign matters to you.
      </p>

      <Textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="I signed because..."
        className="flex-1 min-h-[200px] resize-none text-base"
        maxLength={500}
        disabled={isSubmittingComment}
      />

      <p className="font-dm-sans text-xs text-gray-400 mt-2 mb-4">
        {comment.length}/500 characters
      </p>

      <div className="space-y-3">
        <Button
          onClick={handleUpdateComment}
          disabled={isSubmittingComment || !comment.trim()}
          size="lg"
          className="w-full h-12 rounded-xl"
        >
          {isSubmittingComment ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              Save Changes
            </>
          )}
        </Button>

        <Button
          onClick={() => {
            // Reset comment to original
            setComment(existingVoice?.comment || "");
            setMode("view");
          }}
          disabled={isSubmittingComment}
          variant="ghost"
          className="w-full h-10 text-sm"
        >
          Cancel
        </Button>
      </div>
    </div>
  );

  // Render selection view
  const renderSelectionView = () => (
    <div className="flex flex-col h-full px-4 py-8">
      {/* Icon */}
      <div className="w-12 h-12 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center mb-6">
        <Mic className="w-6 h-6 text-purple-600 dark:text-purple-400" />
      </div>

      <h2 className="font-author text-xl font-semibold text-gray-900 dark:text-white mb-2">
        Add your voice
      </h2>
      <p className="font-dm-sans text-gray-500 dark:text-gray-400 mb-8">
        {firstName}, share why this matters to you. Personal stories make campaigns more powerful.
      </p>

      {/* Options */}
      <div className="space-y-3">
        <Button
          onClick={handleStartRecord}
          size="lg"
          className="w-full h-12 rounded-xl justify-start"
        >
          <Video className="w-5 h-5" />
          Record video message
        </Button>

        <Button
          onClick={handleUploadClick}
          variant="outline"
          size="lg"
          className="w-full h-12 rounded-xl justify-start"
        >
          <Upload className="w-5 h-5" />
          Upload a video
        </Button>

        <Button
          onClick={handleCommentMode}
          variant="outline"
          size="lg"
          className="w-full h-12 rounded-xl justify-start"
        >
          <MessageSquare className="w-5 h-5" />
          Write a comment
        </Button>

        {/* Back to campaign - shown at end of flow */}
        <button
          onClick={handleSkip}
          className="w-full h-10 text-sm text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400 transition-colors"
        >
          Back to campaign
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>
    </div>
  );

  return (
    <div className="h-full overflow-y-auto flex flex-col bg-white dark:bg-gray-950">
        {/* Header + Progress Steps - Combined sticky */}
        <div className="sticky top-0 z-10 bg-white dark:bg-gray-950 flex-shrink-0">
          <div className="h-safe-area-inset-top" />
          {/* Nav row */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            {onBack ? (
              <button
                onClick={handleBackNav}
                className="p-2 -ml-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Back"
              >
                <ChevronLeft className="w-5 h-5 text-gray-500" />
              </button>
            ) : heroImageUrl ? (
              <div className="w-10 h-10 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
                <Image
                  src={heroImageUrl}
                  alt=""
                  width={40}
                  height={40}
                  sizes="40px"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-10" />
            )}
            <button
              onClick={handleClose}
              className="p-2 -mr-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
          {/* Title row */}
          <div className="px-4 pb-3 border-b border-gray-100 dark:border-gray-900">
            <h1 className="font-author text-2xl md:text-4xl font-bold text-gray-900 dark:text-white text-center">
              {campaignTitle}
            </h1>
          </div>
          {/* Progress Steps - Only show in select or view mode */}
          {(mode === "select" || mode === "view") && (
            <div className="border-b border-gray-100 dark:border-gray-900">
              <CampaignProgressStepsCompact currentStep="voice" onStepClick={onStepClick} />
            </div>
          )}
        </div>

        {/* Hero Image - only show in select mode */}
        {mode === "select" && (
          <div className="relative w-full h-40 md:h-64 flex-shrink-0">
            <Image
              src={heroImageUrl || "/renee.webp"}
              alt={campaignTitle}
              fill
              sizes="(min-width: 768px) 768px, 100vw"
              className="object-cover"
              style={{ objectPosition: "center 75%" }}
            />
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 flex flex-col max-w-md mx-auto w-full">
          {isLoadingVoice ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
            </div>
          ) : (
            <>
              {mode === "select" && renderSelectionView()}
              {mode === "record" && renderRecordingView()}
              {mode === "preview" && renderPreviewView()}
              {mode === "upload" && renderUploadView()}
              {mode === "comment" && renderCommentView()}
              {mode === "view" && renderExistingVoiceView()}
              {mode === "edit-comment" && renderEditCommentView()}
            </>
          )}
        </div>

    </div>
  );
}
