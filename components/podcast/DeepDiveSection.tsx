import * as React from "react";
import { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import Text from "@/components/ui/atoms/typography/Text";
import { Link } from "@/components/ui/atoms/typography/Link";

export interface DeepDiveSectionProps {
  links: PodcastEmbeddedMedia[];
  className?: string;
}

/**
 * Component to display "Deep Dive" links as bullet points
 * Each link shows truncated description text that links to the URL
 */
export const DeepDiveSection: React.FC<DeepDiveSectionProps> = ({
  links,
  className = "",
}) => {
  // Filter to display only approved links and sort by order
  const sortedLinks = React.useMemo(() => {
    return links
      .filter((link) => link.status === "approved")
      .sort((a, b) => a.order - b.order);
  }, [links]);

  // Truncate description to a reasonable length (e.g., 100 characters)
  // If description is missing, use the URL as the display text
  const truncateDescription = (description: string | null | undefined, maxLength: number = 100): string => {
    if (!description) return "";
    if (description.length <= maxLength) return description;
    return description.substring(0, maxLength).trim() + "...";
  };

  if (sortedLinks.length === 0) {
    return null;
  }

  return (
    <div className={`w-full ${className}`}>
      <Text variant="h4" className="mb-4">
        Dive deeper:
      </Text>
      <ul className="space-y-2 list-disc list-inside">
        {sortedLinks.map((link) => {
          const displayText = link.description 
            ? truncateDescription(link.description)
            : link.asset_url;
          
          return (
            <li key={link.id} className="text-base">
              <Link
                href={link.asset_url}
                variant="linkS"
                external
                textClassName="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300"
              >
                {displayText}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};


