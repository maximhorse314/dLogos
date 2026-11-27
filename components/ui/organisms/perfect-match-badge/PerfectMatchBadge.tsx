import React from "react";
import { cn } from "@/utils/utils";
import { Text } from "@/components/ui/atoms/typography/Text";
import { AvatarGroup } from "@/components/ui/molecules/avatar-group/AvatarGroup";
import { Icon } from "@/components/ui/atoms/icons/Icon";

export interface PerfectMatchBadgeProps {
  /**
   * Nomination ID to fetch vote count
   */
  nominationId?: string | null;
  /**
   * Vote count (if already available, will override fetched count)
   */
  voteCount?: number;
  /**
   * Array of avatar data for voters
   */
  avatars?: {
    src: string;
    alt: string;
    name?: string;
  }[];
  /**
   * Maximum number of avatars to display
   */
  maxAvatars?: number;
  /**
   * Additional CSS classes
   */
  className?: string;
}

export const PerfectMatchBadge: React.FC<PerfectMatchBadgeProps> = ({
  nominationId,
  voteCount: propVoteCount,
  avatars = [],
  maxAvatars = 3,
  className,
}) => {
  // Use voteCount prop if provided, otherwise default to 0
  // The vote count should be fetched in the parent component using usePodcastNominationVoteCount
  const voteCount = propVoteCount ?? 0;
  const displayAvatars = avatars.slice(0, maxAvatars);
  
  // Generate unique IDs for SVG elements
  const gradientId = React.useId();
  const clipPathId = React.useId();

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center p-6 sm:p-8",
        className
      )}
    >
      {/* Star Icon Background */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Icon
          variant="badge"
          className="w-[152px] h-[155px] opacity-100"
        />
      </div>

      {/* Content Container - Dark blob with wavy edges and gold border */}
      <div className="relative z-10 w-[152px] h-[155px]">
        {/* SVG for border and mask */}
        <svg
          className="absolute inset-0"
          width="152"
          height="155"
          viewBox="0 0 152 155"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient
              id={gradientId}
              x1="-37.5778"
              y1="77.5"
              x2="184.511"
              y2="77.5"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset="0.4" stopColor="#FFCC5F" />
              <stop offset="0.7" stopColor="#E0C995" />
              <stop offset="0.9" stopColor="white" />
            </linearGradient>
            <mask id={clipPathId}>
              <path
                d="M66.3698 10.5168C72.3856 6.05295 80.6143 6.05294 86.6302 10.5168L91.5794 14.1893C94.5852 16.4196 98.2431 17.5957 101.986 17.5349L108.149 17.4349C115.694 17.3124 122.417 22.1788 124.658 29.3849L126.374 34.9034C127.501 38.5282 129.809 41.6714 132.93 43.8323L137.681 47.122C143.959 51.4695 146.568 59.4702 144.06 66.6833L142.24 71.9153C140.982 75.5322 140.982 79.4678 142.24 83.0847L144.06 88.3167C146.568 95.5298 143.959 103.531 137.681 107.878L132.93 111.168C129.809 113.329 127.501 116.472 126.374 120.097L124.658 125.615C122.417 132.821 115.694 137.688 108.149 137.565L101.986 137.465C98.2431 137.404 94.5852 138.58 91.5794 140.811L86.6302 144.483C80.6144 148.947 72.3857 148.947 66.3698 144.483L61.4206 140.811C58.4148 138.58 54.7569 137.404 51.0145 137.465L44.8514 137.565C37.3059 137.688 30.5829 132.821 28.3421 125.615L26.6262 120.097C25.4991 116.472 23.1912 113.329 20.0704 111.168L15.3193 107.878C9.0406 103.531 6.43152 95.5298 8.94031 88.3167L10.7601 83.0847C12.0181 79.4678 12.0181 75.5322 10.7601 71.9153L8.94031 66.6833C6.43152 59.4702 9.04059 51.4695 15.3193 47.122L20.0704 43.8323C23.1912 41.6714 25.4991 38.5282 26.6262 34.9034L28.3421 29.3849C30.5829 22.1788 37.3059 17.3124 44.8514 17.4349L51.0145 17.5349C54.7569 17.5957 58.4148 16.4196 61.4206 14.1893L66.3698 10.5168Z"
                fill="white"
              />
            </mask>
          </defs>
          {/* Golden border path */}
          <path
            d="M66.2041 3.45703C72.0055 -0.819473 79.9945 -0.819478 85.7959 3.45703L93.042 8.79883C96.0279 10.9999 99.677 12.1618 103.411 12.1016L112.476 11.9561C119.736 11.839 126.196 16.4426 128.323 23.2402L130.982 31.7363C132.079 35.2395 134.335 38.2841 137.394 40.3877L144.815 45.4922C150.756 49.5787 153.221 57.0216 150.867 63.7461L147.924 72.1523C146.71 75.6182 146.71 79.3818 147.924 82.8477L150.867 91.2539C153.221 97.9784 150.756 105.421 144.815 109.508L137.394 114.612C134.335 116.716 132.079 119.761 130.982 123.264L128.323 131.76C126.196 138.557 119.736 143.161 112.476 143.044L103.411 142.898C99.677 142.838 96.0279 144 93.042 146.201L85.7959 151.543C79.9945 155.819 72.0055 155.819 66.2041 151.543L58.958 146.201C55.9721 144 52.323 142.838 48.5889 142.898L39.5244 143.044C32.2642 143.161 25.8044 138.557 23.6768 131.76L21.0176 123.264C19.9211 119.761 17.6646 116.716 14.6064 114.612L7.18457 109.508C1.24386 105.421 -1.22147 97.9784 1.13281 91.2539L4.07617 82.8477C5.2896 79.3818 5.2896 75.6182 4.07617 72.1523L1.13281 63.7461C-1.22147 57.0216 1.24385 49.5787 7.18457 45.4922L14.6064 40.3877C17.6646 38.2841 19.9211 35.2395 21.0176 31.7363L23.6768 23.2402C25.8044 16.4426 32.2642 11.839 39.5244 11.9561L48.5889 12.1016C52.323 12.1618 55.9721 10.9999 58.958 8.79883L66.2041 3.45703Z"
            stroke={`url(#${gradientId})`}
            strokeWidth="0.5"
            fill="none"
          />
        </svg>
        {/* Content masked to blob shape */}
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 py-8 bg-dld-darkGrey"
          style={{
            mask: `url(#${clipPathId})`,
            WebkitMask: `url(#${clipPathId})`,
            maskImage: `url(#${clipPathId})`,
            WebkitMaskImage: `url(#${clipPathId})`,
          }}
        >
          {/* Perfect Match Text */}
          <Text variant="bodyXS" className="text-dld-white text-center">
            Perfect Match
          </Text>

          {/* Avatar Group */}
          {displayAvatars.length > 0 && (
            <AvatarGroup
              avatars={displayAvatars}
              variant="hexagon"
              size="xs"
              max={maxAvatars}
              spacing="tight"
              showCount={false}
            />
          )}

          {/* Vote Count Text */}
          <Text variant="bodyXS" className="text-dld-white text-center">
            <>
              <span className="text-dld-goldInk">+ {voteCount}</span>{" "}
              {voteCount === 1 ? "person voted" : "people voted"}
            </>
          </Text>
        </div>
      </div>
    </div>
  );
};

export default PerfectMatchBadge;

