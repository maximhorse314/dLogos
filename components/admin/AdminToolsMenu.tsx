"use client";

import { MoreVertical } from "lucide-react";
import { AdminEditButton, type PodcastInfo, type SpeakerInfo } from "@/components/admin/AdminEditButton";

interface AdminToolsMenuProps {
  // Required context data for nomination tools
  podcast: PodcastInfo;
  speaker: SpeakerInfo;
  
  // Optional callbacks
  onEmbedMediaSuccess?: () => void;
}


export function AdminToolsMenu({
  podcast,
  speaker,
  onEmbedMediaSuccess,
}: AdminToolsMenuProps) {
  return (
    <AdminEditButton
      context="nomination"
      podcast={podcast}
      speaker={speaker}
      onEmbedMediaSuccess={onEmbedMediaSuccess}
      variant="ghost"
      size="sm"
      iconOnly={true}
      icon={MoreVertical}
      label="" // Empty label since iconOnly is true
      align="end"
      // Nomination context tools: Add Votes and Embed Media only
      showBulkNominations={false}
      showAddVoterFromCSV={false}
      showAddVoterFromTweet={false}
      showEmbedMedia={true}
      showAddVotes={true}
    />
  );
}

