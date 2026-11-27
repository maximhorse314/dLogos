"use client";

import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Image,
  Video,
  Users,
  Check,
  X,
  ExternalLink,
  Loader2,
  AlertCircle,
  Eye,
} from "lucide-react";

// ============================================================================
// TYPES
// ============================================================================

interface PendingMedia {
  id: string;
  podcast_id: string;
  x_handle: string;
  asset_url: string;
  description: string | null;
  media_type: string | null;
  platform: string | null;
  creator_id: string | null;
  created_at: string;
  podcast?: {
    name: string;
    slug: string;
  };
  nominee?: {
    first_name: string | null;
    last_name: string | null;
  };
  creator?: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  };
}

interface PendingVideo {
  id: string;
  podcast_id: string;
  x_handle: string;
  signature_id: string | null;
  mux_playback_id: string | null;
  status: string;
  moderation_status: string;
  created_at: string;
  podcast?: {
    name: string;
    slug: string;
  };
  nominee?: {
    first_name: string | null;
    last_name: string | null;
  };
  signature?: {
    first_name: string;
    last_name: string;
    email: string;
  };
}

// ============================================================================
// MEDIA MODERATION TAB
// ============================================================================

function MediaModerationQueue() {
  const [media, setMedia] = useState<PendingMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<PendingMedia | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  useEffect(() => {
    fetchPendingMedia();
  }, []);

  const fetchPendingMedia = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/v2/admin/nominations/media/pending");
      const result = await response.json();

      if (result.success) {
        setMedia(result.data || []);
      } else {
        setError(result.message || result.error || "Failed to fetch pending media");
      }
    } catch (err) {
      setError("Failed to fetch pending media");
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (mediaItem: PendingMedia) => {
    setProcessingId(mediaItem.id);
    try {
      const response = await fetch(
        `/api/v2/podcasts/${mediaItem.podcast_id}/nominations/${mediaItem.x_handle}/media/${mediaItem.id}/moderate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast({ title: "Success", description: "Media approved" });
        setMedia((prev) => prev.filter((m) => m.id !== mediaItem.id));
      } else {
        toast({
          title: "Error",
          description: result.message || result.error || "Failed to approve",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to approve media",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async () => {
    if (!selectedMedia) return;

    setProcessingId(selectedMedia.id);
    try {
      const response = await fetch(
        `/api/v2/podcasts/${selectedMedia.podcast_id}/nominations/${selectedMedia.x_handle}/media/${selectedMedia.id}/moderate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reject",
            rejection_reason: rejectionReason || "Content does not meet guidelines",
          }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast({ title: "Success", description: "Media rejected" });
        setMedia((prev) => prev.filter((m) => m.id !== selectedMedia.id));
        setRejectDialogOpen(false);
        setSelectedMedia(null);
        setRejectionReason("");
      } else {
        toast({
          title: "Error",
          description: result.message || result.error || "Failed to reject",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to reject media",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  const getPlatformBadge = (platform: string | null, mediaType: string | null) => {
    const type = platform || mediaType || "link";
    const colors: Record<string, string> = {
      twitter: "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200",
      youtube: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
      tiktok: "bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-200",
      instagram: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
      reddit: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
      article: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200",
      link: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    };
    return (
      <Badge className={colors[type] || colors.link}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
      </Badge>
    );
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4 border rounded-lg">
            <Skeleton className="h-12 w-12 rounded" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-[200px]" />
              <Skeleton className="h-4 w-[300px]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <AlertCircle className="h-12 w-12 mx-auto text-destructive mb-4" />
        <p className="text-destructive">{error}</p>
        <Button variant="outline" onClick={fetchPendingMedia} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  if (media.length === 0) {
    return (
      <div className="text-center py-12">
        <Image className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-muted-foreground">No pending media submissions</p>
      </div>
    );
  }

  return (
    <>
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[200px]">Nomination</TableHead>
              <TableHead>Media</TableHead>
              <TableHead className="w-[120px]">Type</TableHead>
              <TableHead className="w-[150px]">Submitted by</TableHead>
              <TableHead className="w-[120px] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {media.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="text-sm font-medium">
                    {item.nominee?.first_name} {item.nominee?.last_name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    on {item.podcast?.name}
                  </div>
                </TableCell>
                <TableCell>
                  <a
                    href={item.asset_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline flex items-center gap-1"
                  >
                    <ExternalLink className="h-3 w-3" />
                    View link
                  </a>
                  {item.description && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-1">
                      {item.description}
                    </p>
                  )}
                </TableCell>
                <TableCell>{getPlatformBadge(item.platform, item.media_type)}</TableCell>
                <TableCell>
                  <div className="text-sm">
                    {item.creator?.first_name} {item.creator?.last_name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {item.creator?.email}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleApprove(item)}
                      disabled={processingId === item.id}
                      className="text-green-600 hover:text-green-700 hover:bg-green-50"
                    >
                      {processingId === item.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedMedia(item);
                        setRejectDialogOpen(true);
                      }}
                      disabled={processingId === item.id}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Reject Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Media</DialogTitle>
            <DialogDescription>
              Provide a reason for rejecting this media submission. This will be sent to the submitter.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Reason for rejection..."
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={processingId !== null}
            >
              {processingId ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ============================================================================
// VIDEO MODERATION TAB
// ============================================================================

function VideoModerationQueue() {
  const [videos, setVideos] = useState<PendingVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<PendingVideo | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  useEffect(() => {
    fetchPendingVideos();
  }, []);

  const fetchPendingVideos = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/v2/admin/nominations/videos/pending");
      const result = await response.json();

      if (result.success) {
        setVideos(result.data || []);
      } else {
        setError(result.message || result.error || "Failed to fetch pending videos");
      }
    } catch (err) {
      setError("Failed to fetch pending videos");
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (video: PendingVideo) => {
    setProcessingId(video.id);
    try {
      const response = await fetch(
        `/api/v2/podcasts/${video.podcast_id}/nominations/${video.x_handle}/videos/${video.id}/moderate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast({ title: "Success", description: "Video approved" });
        setVideos((prev) => prev.filter((v) => v.id !== video.id));
      } else {
        toast({
          title: "Error",
          description: result.message || result.error || "Failed to approve",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to approve video",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async () => {
    if (!selectedVideo) return;

    setProcessingId(selectedVideo.id);
    try {
      const response = await fetch(
        `/api/v2/podcasts/${selectedVideo.podcast_id}/nominations/${selectedVideo.x_handle}/videos/${selectedVideo.id}/moderate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reject",
            rejection_reason: rejectionReason || "Content does not meet guidelines",
          }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast({ title: "Success", description: "Video rejected" });
        setVideos((prev) => prev.filter((v) => v.id !== selectedVideo.id));
        setRejectDialogOpen(false);
        setSelectedVideo(null);
        setRejectionReason("");
      } else {
        toast({
          title: "Error",
          description: result.message || result.error || "Failed to reject",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to reject video",
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4 border rounded-lg">
            <Skeleton className="h-16 w-28 rounded" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-[200px]" />
              <Skeleton className="h-4 w-[300px]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <AlertCircle className="h-12 w-12 mx-auto text-destructive mb-4" />
        <p className="text-destructive">{error}</p>
        <Button variant="outline" onClick={fetchPendingVideos} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="text-center py-12">
        <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-muted-foreground">No pending video submissions</p>
      </div>
    );
  }

  return (
    <>
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[150px]">Preview</TableHead>
              <TableHead className="w-[200px]">Nomination</TableHead>
              <TableHead>Submitted by</TableHead>
              <TableHead className="w-[100px]">Status</TableHead>
              <TableHead className="w-[120px] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {videos.map((video) => (
              <TableRow key={video.id}>
                <TableCell>
                  {video.mux_playback_id && video.status === "ready" ? (
                    <div className="relative w-28 h-16 bg-black rounded overflow-hidden">
                      <img
                        src={`https://image.mux.com/${video.mux_playback_id}/thumbnail.jpg?width=200`}
                        alt="Video thumbnail"
                        className="w-full h-full object-cover"
                      />
                      <a
                        href={`https://stream.mux.com/${video.mux_playback_id}.m3u8`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 hover:opacity-100 transition-opacity"
                      >
                        <Eye className="h-6 w-6 text-white" />
                      </a>
                    </div>
                  ) : (
                    <div className="w-28 h-16 bg-muted rounded flex items-center justify-center">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  <div className="text-sm font-medium">
                    {video.nominee?.first_name} {video.nominee?.last_name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    on {video.podcast?.name}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="text-sm">
                    {video.signature?.first_name} {video.signature?.last_name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {video.signature?.email}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={video.status === "ready" ? "default" : "secondary"}
                  >
                    {video.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleApprove(video)}
                      disabled={processingId === video.id || video.status !== "ready"}
                      className="text-green-600 hover:text-green-700 hover:bg-green-50"
                    >
                      {processingId === video.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedVideo(video);
                        setRejectDialogOpen(true);
                      }}
                      disabled={processingId === video.id}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Reject Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Video</DialogTitle>
            <DialogDescription>
              Provide a reason for rejecting this video submission.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Reason for rejection..."
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={processingId !== null}
            >
              {processingId ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function NominationsAdminSection() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <Users className="h-6 w-6 text-primary" />
            Nomination Moderation
          </CardTitle>
          <CardDescription>
            Review and moderate user-submitted media and video testimonials for nomination pages
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="media" className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="media" className="flex items-center gap-2">
                <Image className="h-4 w-4" />
                Media Queue
              </TabsTrigger>
              <TabsTrigger value="videos" className="flex items-center gap-2">
                <Video className="h-4 w-4" />
                Video Queue
              </TabsTrigger>
            </TabsList>
            <TabsContent value="media">
              <MediaModerationQueue />
            </TabsContent>
            <TabsContent value="videos">
              <VideoModerationQueue />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
