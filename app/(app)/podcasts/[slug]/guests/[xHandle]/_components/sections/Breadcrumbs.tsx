import { Text } from "@/components/ui/atoms/typography/Text";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { EntitySectionProps } from "../../_lib/sectionTypes";

const CRUMB_LINK =
  "text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors";

/** The creation date + breadcrumb trail under the last section (Pages route index.tsx ~5329-5364). */
export function Breadcrumbs({ model }: EntitySectionProps) {
  const { podcast } = model.core;
  const podcastName = podcast.name || "";

  return (
    <div className="pt-8 sm:pt-10 space-y-2">
      {model.createdOn && (
        <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
          Nomination created on {model.createdOn}
        </Text>
      )}

      {/* One line (the names truncate), so the skeleton has its height on every page. */}
      <div className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm">
        <SiteLink href="/" className={`${CRUMB_LINK} shrink-0`}>
          dlogos.xyz
        </SiteLink>
        <span className="shrink-0 text-gray-400 dark:text-gray-600">&gt;</span>
        <SiteLink href={`/podcasts/${podcast.slug || ""}`} prefetch={false} className={`${CRUMB_LINK} min-w-0 max-w-[45%] shrink-0 truncate`}>
          {podcastName}
        </SiteLink>
        <span className="shrink-0 text-gray-400 dark:text-gray-600">&gt;</span>
        <Text variant="bodyS" className="min-w-0 truncate text-gray-900 dark:text-white">
          {model.nomineeName && podcastName ? `Get ${model.nomineeName} on ${podcastName}!` : "Nomination"}
        </Text>
      </div>
    </div>
  );
}
