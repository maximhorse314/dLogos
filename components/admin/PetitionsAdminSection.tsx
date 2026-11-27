"use client";

import React, { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Plus,
  Search,
  Edit,
  ExternalLink,
  Users,
  Video,
  MoreVertical,
  Archive,
  Eye,
  Pause,
  Play,
  Loader2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { PetitionEditor } from "./PetitionEditor";
import { getFEAccessToken } from "@/utils/auth";

interface Petition {
  id: string;
  slug: string;
  title: string;
  hook?: string;
  description?: string;
  hero_image_url?: string;
  hero_video_url?: string;
  gofundme_url?: string;
  gofundme_amount_raised?: number;
  gofundme_donor_count?: number;
  signature_goal?: number;
  video_goal?: number;
  status: "active" | "paused" | "completed" | "archived";
  topics?: string[];
  media?: unknown[];
  sources?: unknown[];
  signature_count: number;
  video_count: number;
  created_at: string;
  updated_at: string;
}

const fetcher = async (url: string) => {
  const token = await getFEAccessToken();
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) throw new Error("Failed to fetch");
  const json = await res.json();
  return json.data;
};

const statusColors: Record<Petition["status"], string> = {
  active: "bg-green-500/10 text-green-500 border-green-500/20",
  paused: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
  completed: "bg-blue-500/10 text-blue-500 border-blue-500/20",
  archived: "bg-gray-500/10 text-gray-500 border-gray-500/20",
};

export function PetitionsAdminSection() {
  const [searchQuery, setSearchQuery] = useState("");
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPetition, setEditingPetition] = useState<Petition | null>(null);
  const [isUpdating, setIsUpdating] = useState<string | null>(null);

  const { data: petitions, error, isLoading, mutate } = useSWR<Petition[]>(
    "/api/v2/admin/petitions?includeArchived=true",
    fetcher,
    {
      revalidateOnFocus: false,
    }
  );

  const filteredPetitions = petitions?.filter(
    (petition) =>
      petition.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      petition.slug.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleCreateNew = () => {
    setEditingPetition(null);
    setIsEditorOpen(true);
  };

  const handleEdit = (petition: Petition) => {
    setEditingPetition(petition);
    setIsEditorOpen(true);
  };

  const handleStatusChange = async (petition: Petition, newStatus: Petition["status"]) => {
    setIsUpdating(petition.id);
    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/admin/petitions/${petition.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) throw new Error("Failed to update status");

      toast.success(`Petition ${newStatus === "active" ? "activated" : newStatus}`);
      mutate();
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("Failed to update petition status");
    } finally {
      setIsUpdating(null);
    }
  };

  const handleArchive = async (petition: Petition) => {
    if (!confirm(`Are you sure you want to archive "${petition.title}"?`)) return;

    setIsUpdating(petition.id);
    try {
      const token = await getFEAccessToken();
      const res = await fetch(`/api/v2/admin/petitions/${petition.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) throw new Error("Failed to archive");

      toast.success("Petition archived successfully");
      mutate();
    } catch (error) {
      console.error("Error archiving petition:", error);
      toast.error("Failed to archive petition");
    } finally {
      setIsUpdating(null);
    }
  };

  const handleEditorClose = () => {
    setIsEditorOpen(false);
    setEditingPetition(null);
  };

  const handleEditorSuccess = () => {
    mutate();
    handleEditorClose();
  };

  if (error) {
    return (
      <div className="p-6 text-center">
        <p className="text-red-500">Failed to load petitions. Please try again.</p>
        <Button onClick={() => mutate()} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Petitions</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Create and manage petitions (campaigns)
          </p>
        </div>
        <Button onClick={handleCreateNew} className="gap-2">
          <Plus className="w-4 h-4" />
          New Petition
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <Input
          placeholder="Search petitions..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* Petitions List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
        </div>
      ) : filteredPetitions && filteredPetitions.length > 0 ? (
        <div className="grid gap-4">
          {filteredPetitions.map((petition) => (
            <Card
              key={petition.id}
              className={`transition-opacity ${isUpdating === petition.id ? "opacity-50" : ""}`}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  {/* Left side - Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-gray-900 dark:text-white truncate">
                        {petition.title}
                      </h3>
                      <Badge
                        variant="outline"
                        className={statusColors[petition.status]}
                      >
                        {petition.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
                      /petitions/{petition.slug}
                    </p>
                    {petition.hook && (
                      <p className="text-sm text-gray-600 dark:text-gray-300 line-clamp-2 mb-3">
                        {petition.hook}
                      </p>
                    )}
                    {/* Stats */}
                    <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-4 h-4" />
                        {petition.signature_count.toLocaleString()} signatures
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Video className="w-4 h-4" />
                        {petition.video_count.toLocaleString()} videos
                      </span>
                      {petition.signature_goal && (
                        <span className="text-xs">
                          Goal: {petition.signature_goal.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right side - Actions */}
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleEdit(petition)}
                    >
                      <Edit className="w-4 h-4 mr-1" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      asChild
                    >
                      <a
                        href={`/petitions/${petition.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Eye className="w-4 h-4 mr-1" />
                        View
                      </a>
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {petition.status === "active" ? (
                          <DropdownMenuItem
                            onClick={() => handleStatusChange(petition, "paused")}
                          >
                            <Pause className="w-4 h-4 mr-2" />
                            Pause
                          </DropdownMenuItem>
                        ) : petition.status === "paused" ? (
                          <DropdownMenuItem
                            onClick={() => handleStatusChange(petition, "active")}
                          >
                            <Play className="w-4 h-4 mr-2" />
                            Activate
                          </DropdownMenuItem>
                        ) : null}
                        {petition.status !== "completed" && (
                          <DropdownMenuItem
                            onClick={() => handleStatusChange(petition, "completed")}
                          >
                            <ExternalLink className="w-4 h-4 mr-2" />
                            Mark Complete
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => handleArchive(petition)}
                          className="text-red-600"
                        >
                          <Archive className="w-4 h-4 mr-2" />
                          Archive
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              {searchQuery ? "No petitions found matching your search." : "No petitions yet."}
            </p>
            {!searchQuery && (
              <Button onClick={handleCreateNew}>
                <Plus className="w-4 h-4 mr-2" />
                Create Your First Petition
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Petition Editor Modal */}
      <PetitionEditor
        isOpen={isEditorOpen}
        onClose={handleEditorClose}
        onSuccess={handleEditorSuccess}
        petition={editingPetition}
      />
    </div>
  );
}
