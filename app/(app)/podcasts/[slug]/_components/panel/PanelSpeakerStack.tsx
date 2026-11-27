import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import type { PodcastEventPerson } from "@/constants/podcastEvents";
import { profileUrl } from "@/lib/seo/profileUrl";

/**
 * The faces of everyone on stage, overlapping, for the podcast-page banner.
 * Hover or focus shows who they are; a speaker with a dLogos page links to it
 * (by X handle, which redirects to the profile's slug in each environment). The
 * rest show the tooltip only: nobody gets a page made for them here.
 */
export function PanelSpeakerStack({ people }: { people: readonly PodcastEventPerson[] }) {
  return (
    <ul className="flex items-center -space-x-2" aria-label="On stage">
      {people.map((p) => {
        const avatar = <GoldRingAvatar name={p.name} imageUrl={p.photo} size="md" />;
        const label = `${p.name}, ${p.role}`;
        return (
          <li key={p.name} className="relative hover:z-10 focus-within:z-10">
            <HoverTip
              label={
                <>
                  <span className="block font-medium">{p.name}</span>
                  <span className="block opacity-80">{p.role}</span>
                </>
              }
            >
              {p.xHandle ? (
                <SiteLink
                  href={profileUrl(p.xHandle)}
                  aria-label={label}
                  className="rounded-full transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet"
                >
                  {avatar}
                </SiteLink>
              ) : (
                <span tabIndex={0} aria-label={label} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet">
                  {avatar}
                </span>
              )}
            </HoverTip>
          </li>
        );
      })}
    </ul>
  );
}
