"use client";

import { useActionState, useEffect } from "react";
import { CheckCircle2, Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import type { Envelope } from "@/types/api";
import { ResponsiveModal } from "@/app/_shared/islands/dialogs/ResponsiveModal";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { suggestSpeaker } from "../../actions";
import type { DialogProps } from "./types";

/**
 * "Add a speaker": the App Router copy of `components/profile/SuggestSpeakerModal.tsx` (same
 * markup and copy), mounted on the click that opens it. The form posts to the `suggestSpeaker`
 * Server Action, which reads the fan from the identity cookie and captures the event; its
 * envelope's `message` is the toast. Closing unmounts it, so the form needs no reset.
 */

const FIELD = "bg-white dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 focus:ring-2 focus:ring-dld-violet/30";

const HANDLES = [
  { key: "xHandle", label: "X (Twitter)", placeholder: "@username" },
  { key: "instagramHandle", label: "Instagram", placeholder: "@username" },
  { key: "tiktokHandle", label: "TikTok", placeholder: "@username" },
  { key: "youtubeHandle", label: "YouTube", placeholder: "@channel" },
  { key: "linkedinHandle", label: "LinkedIn", placeholder: "username or URL" },
  { key: "redditHandle", label: "Reddit", placeholder: "u/username" },
] as const;

type State = Envelope<{ kind: "speaker" }> | null;

export default function SuggestSpeakerDialog({ onClose }: DialogProps) {
  const [state, submit, pending] = useActionState<State, FormData>((_prev, form) => suggestSpeaker(Object.fromEntries(form)), null);
  const sent = state?.success === true;

  useEffect(() => {
    if (!state) return;
    toast(
      state.success
        ? { title: "Thanks for your suggestion!", description: state.message }
        : { title: "Couldn't send that", description: state.message, variant: "destructive" },
    );
    if (!state.success) return;
    const timer = window.setTimeout(onClose, 2000);
    return () => window.clearTimeout(timer);
  }, [state, onClose]);

  return (
    <>
      <ResponsiveModal isOpen onClose={onClose} title="Add New Speaker" maxWidth="max-w-[550px]">
        <div className="px-6 pb-6">
          <div className="mx-auto w-12 h-12 rounded-full bg-dld-violet/10 flex items-center justify-center mb-4">
            <UserPlus className="w-6 h-6 text-dld-violet" />
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
            Know someone who should be on podcasts? Add them to our list so you can nominate them as a guest.
          </p>

          {sent ? (
            <div className="flex flex-col items-center justify-center py-8">
              <CheckCircle2 className="w-16 h-16 text-green-500 mb-4" />
              <p className="text-lg font-medium text-center">Suggestion Received!</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-2">Thank you for helping us grow our speaker database.</p>
            </div>
          ) : (
            <form action={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="speakerName">Speaker Name *</Label>
                <Input id="speakerName" name="speakerName" placeholder="e.g., Jordan Hall" required disabled={pending} className={FIELD} />
              </div>

              <div className="space-y-3">
                <Label className="text-sm font-medium">Social Media Handles (all optional)</Label>
                <p className="text-xs text-gray-500 dark:text-gray-400 -mt-1">Adding handles helps us verify and add them faster</p>

                <div className="grid grid-cols-2 gap-3">
                  {HANDLES.map((h) => (
                    <div key={h.key} className="space-y-1">
                      <Label htmlFor={h.key} className="text-xs text-gray-500">
                        {h.label}
                      </Label>
                      <Input id={h.key} name={h.key} placeholder={h.placeholder} disabled={pending} className={`h-9 ${FIELD}`} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reason">Why should they be on podcasts? (optional)</Label>
                <Textarea
                  id="reason"
                  name="reason"
                  placeholder="Tell us why this person would make a great podcast guest..."
                  disabled={pending}
                  rows={3}
                  className={FIELD}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={pending}>
                  Cancel
                </Button>
                <Button type="submit" className="flex-1 bg-dld-violet hover:bg-dld-violet/90 text-white" disabled={pending}>
                  {pending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    "Add Speaker"
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </ResponsiveModal>
      <LazyToaster />
    </>
  );
}
