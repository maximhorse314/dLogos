import { Check, Link2 } from "lucide-react";
import { cn } from "@/utils/utils";
import { share } from "./delegated";

/** Copies the video's permalink through the share chokepoint (`data-copied` flips on success). */
export function CopyVideoLinkButton({
  permalink,
  videoId,
  voterName,
  className,
}: {
  permalink: string;
  videoId: string;
  voterName: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      {...share(
        "copy_link",
        {
          url: permalink,
          title: `${voterName}'s video`,
          target: { kind: "content", contentType: "video", contentId: videoId, url: permalink },
          surface: "nomination_featured_videos",
        },
        "Video link copied",
      )}
      aria-label={`Copy link to ${voterName}'s video`}
      title="Copy link"
      className={cn("group/copy inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors", className)}
    >
      <Link2 className="w-4 h-4 group-data-[copied=true]/copy:hidden" />
      <Check className="w-4 h-4 hidden group-data-[copied=true]/copy:block" />
    </button>
  );
}
