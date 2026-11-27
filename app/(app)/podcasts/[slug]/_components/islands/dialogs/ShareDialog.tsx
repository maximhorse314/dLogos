"use client";

import { SITE_URL } from "@/lib/seo";
import { RallyShareDialog } from "@/app/_shared/share/RallyShareDialog";
import { ContextShareDialog } from "@/app/_shared/share/ContextShareDialog";
import type { ShareContext } from "@/app/_shared/share/shareContext";
import type { DialogProps } from "./types";

/**
 * Every share on the page that isn't the platform grid: `V3PodcastPage`'s
 * `handleShare` / `handlePodcastShare`. The show, a nominee, a topic, an
 * episode, a fan or a highlight open the rally share sheet
 * (`RallyShareDialog`); anything else (a spotlight takeaway…) the link share
 * sheet (`ContextShareDialog`). `data.context` is the `ShareContext` the
 * markup names. Links are built on the show's CANONICAL URL.
 */
export default function ShareDialog({ data, ctx, onClose }: DialogProps) {
  let context: ShareContext;
  try {
    context = JSON.parse(data.context ?? "") as ShareContext;
  } catch {
    context = { type: "podcast" };
  }
  const podcast = ctx.podcast;

  switch (context.type) {
    case "podcast":
      return <RallyShareDialog onClose={onClose} podcast={podcast} sharePodcast />;
    case "nominee": {
      const [firstName, ...rest] = String(context.name).split(" ");
      return (
        <RallyShareDialog
          onClose={onClose}
          podcast={podcast}
          voteResult={{
            nominee: {
              id: context.xHandle,
              first_name: firstName,
              last_name: rest.join(" ") || undefined,
              x_handle: String(context.xHandle).replace("@", ""),
              image_url: context.imageUrl,
              fields: context.field ? [context.field] : [],
            },
            votesCount: context.voteCount,
          }}
        />
      );
    }
    case "topic":
      return (
        <RallyShareDialog
          onClose={onClose}
          podcast={podcast}
          shapeResult={{
            items: [{ topicText: context.text, topicType: context.topicType, topicAction: "upvoted", upvotes: context.upvotes }],
            speakerXHandle: null,
          }}
        />
      );
    case "episode":
    case "spotlight":
      return (
        <RallyShareDialog
          onClose={onClose}
          podcast={podcast}
          shareEpisode={{ title: context.title, guestName: context.guestName, date: context.date, duration: context.duration }}
        />
      );
    case "contributor":
      return (
        <RallyShareDialog
          onClose={onClose}
          podcast={podcast}
          shareContributor={{ name: context.name, handle: context.handle, points: context.points, rank: context.rank, badge: context.badge }}
        />
      );
    case "highlight":
      return <RallyShareDialog onClose={onClose} podcast={podcast} shareHighlight={{ mediaType: context.mediaType, title: context.title }} />;
    default:
      return (
        <ContextShareDialog
          context={context}
          pageUrl={`${SITE_URL}/podcasts/${podcast.slug}`}
          podcastSlug={podcast.slug}
          previewImageUrl={podcast.image_url}
          onClose={onClose}
        />
      );
  }
}
