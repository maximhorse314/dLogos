"use client";

import { ChangeEvent, useRef, useState } from "react";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Upload, Users } from "lucide-react";
import { useN8nWebhook } from "@/hooks/useN8nWebhook";
import { N8nWebhookKey } from "@/lib/n8n";

const scrapeSpeakerPayloadSchema = z.object({
  usernames: z
    .array(z.string().min(1, "Handle cannot be empty"))
    .min(1, "Add at least one handle"),
  fans_included: z.boolean().optional(),
});

interface AddSpeakersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddSpeakersDialog({ open, onOpenChange }: AddSpeakersDialogProps) {
  const [handlesInput, setHandlesInput] = useState("");
  const [csvError, setCsvError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { trigger: triggerWebhook, isLoading } = useN8nWebhook({
    key: "SCRAPE_SPEAKER_DATA_BY_X_HANDLE" satisfies N8nWebhookKey,
    schema: scrapeSpeakerPayloadSchema,
  });

  const cleanUsernames = (rawInput: string) =>
    Array.from(
      new Set(
        rawInput
          .split(/[\n,]/)
          .map((username) => username.trim())
          .filter(Boolean)
          .map((username) =>
            username.startsWith("@") ? username.slice(1) : username,
          )
          .filter(Boolean),
      ),
    );

  const handleCsvUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const usernames = cleanUsernames(text);

      if (!usernames.length) {
        setCsvError("No valid usernames found in the CSV.");
        return;
      }

      const existing = handlesInput ? cleanUsernames(handlesInput) : [];
      const merged = cleanUsernames([...existing, ...usernames].join(","));

      setHandlesInput(merged.join(", "));
      setCsvError(null);
    } catch (error) {
      console.error("Failed to parse CSV:", error);
      setCsvError("Unable to read the CSV file. Please try again.");
    } finally {
      event.target.value = "";
    }
  };

  const handleSubmit = async () => {
    const usernames = cleanUsernames(handlesInput);

    if (!usernames.length) {
      toast({
        title: "No usernames provided",
        description: "Please add at least one X handle before submitting.",
        variant: "destructive",
      });
      return;
    }

    try {
      await triggerWebhook({
        usernames,
        fans_included: false,
      });

      toast({
        title: "Speakers submitted",
        description: "Speaker data scraping has been triggered successfully.",
      });
      handleClose();
    } catch (error: unknown) {
      console.error("Failed to submit speaker usernames:", error);

      const errorMessage =
        error instanceof z.ZodError
          ? error.errors.map((issue) => issue.message).join(", ")
          : error instanceof Error
            ? error.message
            : "We could not trigger the speaker scraping webhook.";

      toast({
        title: "Submission failed",
        description: errorMessage,
        variant: "destructive",
      });
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      setHandlesInput("");
      setCsvError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Add Speakers by X Handle</DialogTitle>
          <DialogDescription>
            Paste handles separated by commas or upload a CSV to trigger the speaker scraping workflow.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col flex-1 gap-y-4 overflow-y-auto">
          <div className="space-y-2">
            <Label htmlFor="speaker-handles-input">
              Handles (comma or newline separated, with or without @)
            </Label>
            <textarea
              id="speaker-handles-input"
              value={handlesInput}
              onChange={(event) => setHandlesInput(event.target.value)}
              className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="@tylercowen, tferriss, dwarkesh_sp"
            />
          </div>

          <div className="space-y-2">
            <Label>Or upload CSV</Label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleCsvUpload}
              />
              <Button
                type="button"
                variant="outline"
                className="h-10 border-dashed border-muted-foreground/40 text-sm font-medium"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
              >
                <Upload className="mr-2 h-4 w-4" />
                {handlesInput ? "Pick another file" : "Choose CSV file"}
              </Button>
              {handlesInput && (
                <span className="text-sm text-muted-foreground truncate">
                  Loaded {cleanUsernames(handlesInput).length} handles from file
                </span>
              )}
            </div>
            {csvError ? (
              <p className="text-sm text-destructive">{csvError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Usernames can be separated by commas or new lines.
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="flex-shrink-0 border-t pt-4">
          <div className="flex gap-2 w-full justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={isLoading || !handlesInput.trim()}
              className="bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800"
            >
              {isLoading ? "Submitting..." : "Submit Handles"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

