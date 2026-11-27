import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { clsx } from "clsx";
import { Users } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/utils/utils";
import { PodcastCornerBadge } from "@/app/_shared/primitives/PodcastCornerBadge";
import type { SidebarFavorite } from "@/app/_shared/lib/viewer/favorites";

/**
 * One favorite, both ways the sidebar draws it — production's
 * `CollapsedFavoriteItem` and `ExpandedFavoriteItem` (LeftSidebar). The favorites panel picks
 * which one to mount.
 *
 * The expanded row's three view modes (list / compact / grid) are the same
 * markup restyled, so instead of three renders the row reads the list
 * container's `data-view` through Tailwind `group/fav` variants — switching
 * view is an attribute change, not a re-render of 80 rows.
 *
 * Not drawn, as in production today: the verified badge and the green
 * "active" dot (every source hardcodes both to false).
 */

/** Speakers and nominations show a person — round avatar. Podcasts and
 *  episodes show artwork — square. */
const isRound = (item: SidebarFavorite) => item.type === "speakers" || item.type === "nominations";

/** A person's initials under a missing photo: the shared person tile (`.person-initials`, styles/global.css). */
const PERSON_INITIALS = "person-initials rounded-full font-bold";
/** A podcast's or an episode's initials, as before. */
const SQUARE_INITIALS = "rounded-lg font-semibold bg-gradient-to-br from-purple-500/20 to-blue-500/20 text-gray-300";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function collapsedTooltipText(item: SidebarFavorite): string {
  let text = item.name;
  if (item.type === "podcasts" && (item.nomineesCount || 0) > 0) {
    text += `\n${plural(item.nomineesCount!, "nominee", "nominees")}`;
    if ((item.votesCount || 0) > 0) text += ` • ${plural(item.votesCount!, "vote", "votes")}`;
  } else if ((item.type === "nominations" || item.type === "episodes") && item.creator) {
    text += `\n${item.creator}`;
  }
  return text;
}

export function CollapsedFavorite({ item }: { item: SidebarFavorite }) {
  const round = isRound(item);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <SiteLink
          href={item.href}
          className="w-full flex items-center justify-center cursor-pointer transition-all duration-200 rounded-lg px-2 py-2"
        >
          <div className="relative w-8 h-8 flex-shrink-0">
            <Avatar className={clsx("w-full h-full", round ? "rounded-full" : "rounded-lg")}>
              <AvatarImage
                src={item.logo || undefined}
                alt={item.name}
                className={clsx("object-cover", round ? "rounded-full" : "rounded-lg")}
              />
              {/* Cached images load in <300ms; delaying the fallback avoids an
                  initials flash on every refresh (production's reasoning). */}
              <AvatarFallback
                delayMs={300}
                className={clsx("text-sm", round ? PERSON_INITIALS : SQUARE_INITIALS)}
              >
                {getInitials(item.name)}
              </AvatarFallback>
            </Avatar>
            {item.type === "nominations" && <PodcastCornerBadge src={item.badgeLogo} name={item.badgeName} size="sm" />}
          </div>
        </SiteLink>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={12}>
        <p className="whitespace-pre-line">{collapsedTooltipText(item)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export function ExpandedFavorite({ item }: { item: SidebarFavorite }) {
  const round = isRound(item);
  const hasNominees = item.type === "podcasts" && !!item.topNominees?.length;

  const row = (
    <SiteLink
      href={item.href}
      className={clsx(
        "flex cursor-pointer transition-all duration-200 rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a]",
        "items-center gap-3 p-2 group-data-[view=compact]/fav:gap-2",
        "group-data-[view=grid]/fav:flex-col group-data-[view=grid]/fav:text-center",
      )}
    >
      <div className="relative flex-shrink-0 w-12 h-12 group-data-[view=compact]/fav:w-10 group-data-[view=compact]/fav:h-10">
        <Avatar className={clsx("w-full h-full", round ? "rounded-full" : "rounded-lg")}>
          <AvatarImage
            src={item.logo || undefined}
            alt={item.name}
            className={clsx("object-cover", round ? "rounded-full" : "rounded-lg")}
          />
          <AvatarFallback
            delayMs={300}
            className={clsx("text-base group-data-[view=compact]/fav:text-sm", round ? PERSON_INITIALS : SQUARE_INITIALS)}
          >
            {getInitials(item.name)}
          </AvatarFallback>
        </Avatar>
        {item.type === "nominations" && <PodcastCornerBadge src={item.badgeLogo} name={item.badgeName} size="md" />}
      </div>

      <div className="flex-1 min-w-0 group-data-[view=grid]/fav:w-full group-data-[view=grid]/fav:mt-2">
        <div className="flex items-center gap-1 group-data-[view=grid]/fav:justify-center">
          <p className="font-medium text-gray-700 dark:text-[#a89dba] truncate text-sm group-data-[view=compact]/fav:text-xs group-data-[view=grid]/fav:text-center">
            {item.name}
          </p>
        </div>
        {/* Second line: list view only. */}
        <div className="hidden group-data-[view=list]/fav:block">
          {item.type === "podcasts" && (item.nomineesCount || 0) > 0 && (
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-gray-500 dark:text-[#7e7287] flex items-center gap-1">
                <Users className="w-3 h-3" />
                {plural(item.nomineesCount!, "nominee", "nominees")}
              </span>
              {(item.votesCount || 0) > 0 && (
                <span className="text-[10px] text-gray-500 dark:text-[#7e7287]">
                  • {plural(item.votesCount!, "vote", "votes")}
                </span>
              )}
            </div>
          )}
          {/* Nominations: "on {Podcast}". Episodes: the podcast name. */}
          {(item.type === "nominations" || item.type === "episodes") && item.creator && (
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-gray-500 dark:text-[#7e7287] truncate">{item.creator}</span>
            </div>
          )}
        </div>
      </div>
    </SiteLink>
  );

  if (!hasNominees) return row;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={12} className="max-w-xs">
        <div className="space-y-1 max-w-xs">
          <p className="font-semibold text-xs mb-2">Top Nominees:</p>
          {item.topNominees!.slice(0, 3).map((nominee, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs">
              <span className="truncate">
                {nominee.first_name} {nominee.last_name || nominee.x_handle}
              </span>
              <span className="ml-2 text-gray-400">{nominee.votes} votes</span>
            </div>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
