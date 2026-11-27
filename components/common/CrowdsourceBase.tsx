import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ReloadIcon } from "@radix-ui/react-icons";

export interface CrowdsourceBaseProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  formData: {
    link: string;
    message: string;
    submitterName: string;
    submitterEmail: string;
  };
  setFormData: (data: any) => void;
  isSubmitting: boolean;
  handleSubmit: (e: React.FormEvent) => void;
  className?: string;
  title?: string;
  description?: string;
  subtext?: string;
  onCancel?: () => void;
  submitButtonText?: string;
  cancelButtonText?: string;
  triggerButtonText?: string;
}

export const CrowdsourceBase: React.FC<CrowdsourceBaseProps> = ({
  open,
  setOpen,
  formData,
  setFormData,
  isSubmitting,
  handleSubmit,
  className = "",
  title = "Submit Media Link",
  description = "Share a relevant link (video, article, social media post, etc.) that supports this petition. Our team will review it for inclusion.",
  subtext,
  onCancel,
  submitButtonText = "Submit Link",
  cancelButtonText = "Cancel",
  triggerButtonText = "Submit your favorite clip",
}) => {
  const handleInputChange = (field: keyof typeof formData, value: string) => {
    setFormData({
      ...formData,
      [field]: value,
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className={`hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors group ${className}`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mr-2 "
          >
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          <span className="whitespace-nowrap">{triggerButtonText}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="link">Link URL *</Label>
            <Input
              id="link"
              type="url"
              placeholder="https://..."
              value={formData.link}
              onChange={(e) => handleInputChange("link", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="message">Why does this matter?</Label>
            <Textarea
              id="message"
              placeholder="In one or two lines, tell us why this clip hits home for you..."
              value={formData.message}
              onChange={(e) => handleInputChange("message", e.target.value)}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="submitterName">Your Name *</Label>
              <Input
                id="submitterName"
                placeholder="We'll credit you"
                value={formData.submitterName}
                onChange={(e) =>
                  handleInputChange("submitterName", e.target.value)
                }
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="submitterEmail">Your Email *</Label>
              <Input
                id="submitterEmail"
                type="email"
                placeholder="To follow up — never shared"
                value={formData.submitterEmail}
                onChange={(e) =>
                  handleInputChange("submitterEmail", e.target.value)
                }
                required
              />
            </div>
          </div>
          {subtext && (
            <div className="text-xs text-muted-foreground mt-4 pt-2 border-t border-border">
              {subtext}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
                if (onCancel) onCancel();
              }}
              disabled={isSubmitting}
            >
              {cancelButtonText}
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              {isSubmitting ?
                <>
                  <ReloadIcon className="h-4 w-4 mr-2 animate-spin" />
                  Submitting...
                </>
              : submitButtonText}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
