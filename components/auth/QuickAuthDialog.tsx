"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/atoms/button/Button";
import { Loader2, Info } from "lucide-react";
import {
  validateNameEmail,
  isValid,
  type NameEmailErrors,
} from "@/utils/auth/validateNameEmail";
import { shallowLoginEmail } from "@/utils/auth/shallowLoginEmail";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

interface QuickAuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: (info: { firstName: string; lastName: string; email: string }) => void;
  selectedSpeaker?: UserIdentity | null;
  selectedPodcast?: Podcast | null;
  title?: string;
  description?: string;
  submitLabel?: string;
}

export function QuickAuthDialog({
  open,
  onOpenChange,
  onComplete,
  selectedSpeaker,
  selectedPodcast,
  title = "Quick sign-in to vote",
  description = "Add your name and email to make your vote count.",
  submitLabel = "Continue",
}: QuickAuthDialogProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<NameEmailErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Reset form when the dialog closes so a re-open starts blank instead of
  // showing the prior session's values + errors (adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      setFirstName("");
      setLastName("");
      setEmail("");
      setErrors({});
      setSubmitError(null);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validateNameEmail({ firstName, lastName, email });
    setErrors(nextErrors);
    if (!isValid(nextErrors)) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const outcome = await shallowLoginEmail({ firstName, lastName, email });
      // No code step here: an email with an account signs in through the sign-in dialog.
      if (outcome.status === "code_sent") throw new Error(outcome.message);
      onComplete({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
      });
      // Don't call onOpenChange(false) here — the parent decides whether to
      // close based on its own `open` state. When this dialog is used as the
      // EngageModal gate, onOpenChange is wired to onClose; calling it after
      // a successful submit would tear down the engage modal too. The gate
      // unmounts naturally when needsGate flips false on the next render.
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed";
      setSubmitError(msg);
      toast.error("Sign-in failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md z-[110]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {(selectedSpeaker || selectedPodcast) && (
          <div className="text-sm text-gray-600 dark:text-gray-400">
            {selectedSpeaker?.first_name
              ? `${selectedSpeaker.first_name}${selectedSpeaker.last_name ? ` ${selectedSpeaker.last_name}` : ""}`
              : selectedSpeaker?.x_handle}
            {selectedSpeaker && selectedPodcast ? " · " : ""}
            {selectedPodcast?.name}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="qad-first" className="font-dm-sans text-xs font-medium text-foreground">
                First name
              </Label>
              <Input
                id="qad-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                disabled={isSubmitting}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.firstName ? "border-red-500" : ""}`}
              />
              {errors.firstName && <p className="text-xs text-red-500">{errors.firstName}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="qad-last" className="font-dm-sans text-xs font-medium text-foreground">
                Last name
              </Label>
              <Input
                id="qad-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                disabled={isSubmitting}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.lastName ? "border-red-500" : ""}`}
              />
              {errors.lastName && <p className="text-xs text-red-500">{errors.lastName}</p>}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <Label htmlFor="qad-email" className="font-dm-sans text-xs font-medium text-foreground">
                Email
              </Label>
              <span title="Your email is not shown publicly. We use it to update you when the campaign reaches milestones.">
                <Info className="w-3 h-3 text-gray-400" />
              </span>
            </div>
            <Input
              id="qad-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              className={`bg-gray-500/[0.04] dark:bg-white/[0.04] ${errors.email ? "border-red-500" : ""}`}
            />
            {errors.email && <p className="text-xs text-red-500">{errors.email}</p>}
          </div>

          {submitError && (
            <p className="text-xs text-red-500 bg-red-50 dark:bg-red-950/30 p-2 rounded">{submitError}</p>
          )}

          <Button type="submit" variant="primary" size="lg" disabled={isSubmitting} className="w-full">
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
