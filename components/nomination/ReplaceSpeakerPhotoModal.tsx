"use client";

import { useState, useRef } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Upload } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";

interface ReplaceSpeakerPhotoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Profile slug (preferred — works for X-less speakers too) or legacy
   *  x_handle. The server route resolves either via resolveNomineeIdentifier. */
  identifier: string;
  /** Optional display name; sent as a `name` form field so the server can
   *  populate first_name when it has to create a new reserved profile row
   *  (only reachable when `identifier` is handle-shaped — slugs always
   *  resolve to an existing profile). */
  hostName?: string;
  /** Called with the new public URL after a successful upload. */
  onUploaded?: (newImageUrl: string) => void;
}

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 5 * 1024 * 1024;

export function ReplaceSpeakerPhotoModal({
  open, onOpenChange, identifier, hostName, onUploaded,
}: ReplaceSpeakerPhotoModalProps) {
  const { accessToken } = useAccessToken();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handlePick = (f: File | null) => {
    if (!f) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      toast({ title: "File too large", description: "Max 5 MB.", variant: "destructive" });
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setIsUploading(true);
    try {
      // A slug never has a leading '@' and is already lowercase, so this
      // transform is a safe no-op for either kind of identifier.
      const cleanIdentifier = identifier.replace(/^@/, "").toLowerCase();
      const formData = new FormData();
      formData.append("file", file);
      if (hostName && hostName.trim()) {
        formData.append("name", hostName.trim());
      }
      const res = await fetch(`/api/v2/admin/speakers/${cleanIdentifier}/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || "Upload failed");
      }
      const { image_url, invalidated_count } = data.data as {
        image_url: string; invalidated_count: number;
      };
      toast({
        title: "Photo updated",
        description: `${invalidated_count} share image${invalidated_count === 1 ? "" : "s"} will regenerate on next visit.`,
      });
      onUploaded?.(image_url);
      onOpenChange(false);
      setFile(null);
      setPreviewUrl(null);
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Replace photo</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
          />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading}
          >
            <Upload className="w-4 h-4 mr-2" />
            {file ? "Choose a different image" : "Choose image"}
          </Button>

          {previewUrl && (
            <div className="flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Preview"
                className="w-32 h-32 rounded-full object-cover ring-2 ring-amber-400"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUploading}
          >
            Cancel
          </Button>
          <Button onClick={handleUpload} disabled={!file || isUploading}>
            {isUploading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Upload
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
