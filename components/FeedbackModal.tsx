    "use client";

import React, { useState } from "react";
import { 
  X,
  MessageSquare,
  Send,
  Image as ImageIcon
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function FeedbackModal({ isOpen, onClose }: FeedbackModalProps) {
  const [feedback, setFeedback] = useState("");
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { userSignedIn, userInfo } = useAuthState();

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!feedback.trim()) {
      toast({
        title: "Error",
        description: "Please provide feedback before submitting.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Get current page URL and user agent for context
      const pageUrl = typeof window !== "undefined" ? window.location.href : "";
      const userAgent = typeof window !== "undefined" ? window.navigator.userAgent : "";
      
      // Prepare user information if logged in
      const userDetails = userSignedIn && userInfo ? {
        email: userInfo.email || "",
        firstName: userInfo.first_name || "",
        lastName: userInfo.last_name || "",
        userId: userInfo.id || ""
      } : null;

      // If there are files, we need to use FormData
      if (attachmentFiles.length > 0) {
        const formData = new FormData();
        formData.append("rating", "5"); // Default rating for general feedback
        formData.append("comment", feedback);
        formData.append("pageUrl", pageUrl);
        formData.append("userAgent", userAgent);
        if (userDetails) {
          formData.append("userDetails", JSON.stringify(userDetails));
        }
        
        // Append all files
        attachmentFiles.forEach((file, index) => {
          formData.append(`file_${index}`, file);
        });

        const response = await fetch("/api/v2/feedbacks/with-attachments", {
          method: "POST",
          body: formData,
        });
        
        const data = await response.json();
        
        if (!response.ok) {
          throw new Error(data.message || data.error || "Failed to submit feedback");
        }
      } else {
        // No files, use regular JSON endpoint
        const response = await fetch("/api/v2/feedbacks", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            rating: 5, // Default rating for general feedback
            comment: feedback,
            pageUrl,
            userAgent,
            userDetails
          }),
        });
        
        const data = await response.json();
        
        if (!response.ok) {
          throw new Error(data.error || "Failed to submit feedback");
        }
      }

      toast({
        title: "Success",
        description: "Thank you for your feedback!",
      });

      // Close modal and reset form
      setFeedback("");
      setAttachmentFiles([]);
      onClose();
    } catch (error) {
      console.error("Failed to process feedback:", error);
      toast({
        title: "Error",
        description: "Something went wrong while submitting your feedback. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
    
    // Check file sizes
    const oversizedFiles = files.filter(file => file.size > MAX_FILE_SIZE);
    
    if (oversizedFiles.length > 0) {
      const sizeInMB = (MAX_FILE_SIZE / (1024 * 1024)).toFixed(0);
      const fileNames = oversizedFiles.map(f => f.name).join(", ");
      toast({
        title: "File too large",
        description: `${fileNames} exceeds ${sizeInMB}MB. Please compress or use a smaller file.`,
        variant: "destructive"
      });
      // Reset the input
      e.target.value = "";
      return;
    }
    
    setAttachmentFiles(prev => [...prev, ...files]);
  };

  const removeFile = (index: number) => {
    setAttachmentFiles(prev => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative flex items-center justify-center min-h-screen p-4">
        <div className="w-full max-w-lg bg-background rounded-xl shadow-lg overflow-hidden animate-in slide-in-from-bottom-2 duration-300 font-author">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-500/20 rounded-lg">
                <MessageSquare className="w-5 h-5 text-purple-500" />
              </div>
              <h2 className="text-xl font-semibold text-foreground">
                Share your feedback
              </h2>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          {/* Content */}
          <div className="p-6">
            {/* Feedback Input */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-muted-foreground mb-3">
                Help us improve
              </label>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Tell us what was confusing, difficult, or what you&apos;d like to see improved."
                className="w-full h-32 bg-background text-foreground placeholder:text-muted-foreground border border-border rounded-lg px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-colors"
              />
            </div>

            {/* File Attachments */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-3">
                <label className="block text-sm font-medium text-muted-foreground">
                  Attachments (optional)
                </label>
                <label className="cursor-pointer">
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-background border border-border rounded-lg hover:bg-muted transition-colors text-sm text-muted-foreground">
                    <ImageIcon className="w-4 h-4" />
                    Add File
                  </div>
                </label>
              </div>
              
              {/* File List */}
              {attachmentFiles.length > 0 && (
                <div className="space-y-2">
                  {attachmentFiles.map((file, index) => (
                    <div key={index} className="flex items-center justify-between p-3 bg-muted rounded-lg border border-border">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-purple-500/20 rounded-lg flex items-center justify-center">
                          <ImageIcon className="w-4 h-4 text-purple-500" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground truncate max-w-[200px]">
                            {file.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {(file.size / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => removeFile(index)}
                        className="p-1 hover:bg-background rounded transition-colors"
                      >
                        <X className="w-4 h-4 text-muted-foreground" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={onClose}
                className="flex-1"
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={!feedback.trim() || isSubmitting}
                className="flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4 mr-2" />
                {isSubmitting ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
