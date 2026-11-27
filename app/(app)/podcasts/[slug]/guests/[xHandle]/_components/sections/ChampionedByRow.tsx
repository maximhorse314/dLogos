import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { initialsFromName } from "@/utils/utils";
import { loadCatalysts } from "../../_lib/loaders/sectionPages";
import { championFaces, type ChampionFace } from "../../_lib/championedBy";
import type { NominationEntityModel } from "../../_lib/pageModel";

/**
 * "CHAMPIONED BY", under the hero image (GoFundMe's organizer line, for us the people
 * who claimed this nomination or whom ops marked as backing it).
 *
 * The same read the Key Catalysts section makes (`loadCatalysts`, request-cached),
 * first page only, which lists champions first. It renders only when that section is
 * visible: hiding Key Catalysts hides catalysts on the page. Each face links to that
 * person's catalyst page (`/c/<handle>`), or to the section when they have none; a lone
 * champion is also named. The hover card carries the name, the role line and the first
 * sentence of why their voice matters.
 */

/** A champion's own page through `SiteLink`; without one, the Key Catalysts section. */
function ChampionLink({ href, ...rest }: Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string | null }) {
  return href ? <SiteLink href={href} {...rest} /> : <a href="#catalysts" {...rest} />;
}

function Face({ face, first }: { face: ChampionFace; first: boolean }) {
  return (
    <HoverTip
      side="bottom"
      className={first ? "" : "-ml-2"}
      bubbleClassName="mt-2 w-64 max-w-[16rem] text-left leading-snug"
      label={
        <span className="block">
          <span className="block font-semibold">{face.name}</span>
          {face.descriptor && <span className="mt-0.5 block opacity-80">{face.descriptor}</span>}
          {face.why && <span className="mt-1.5 block opacity-90">{face.why}</span>}
        </span>
      }
    >
      <ChampionLink
        href={face.href}
        aria-label={face.href ? `${face.name}, championing this nomination. Open their page.` : `${face.name}, championing this nomination.`}
        className="relative block h-7 w-7 overflow-hidden rounded-full ring-2 ring-[#fbf6f0] transition-transform hover:z-10 hover:-translate-y-0.5 dark:ring-[#0e0b16]"
      >
        <span aria-hidden="true" className="person-initials absolute inset-0 flex items-center justify-center text-[10px] font-semibold">
          {initialsFromName(face.name)}
        </span>
        <AvatarPhoto src={face.imageUrl} alt="" width={28} height={28} className="absolute inset-0 h-full w-full object-cover" />
      </ChampionLink>
    </HoverTip>
  );
}

export async function ChampionedByRow({ model }: { model: NominationEntityModel }) {
  if (!model.visible("catalysts")) return null;
  const { catalysts } = await loadCatalysts(model.routeParams.slug, model.routeParams.xHandle);
  const { faces, more } = championFaces(catalysts);
  if (faces.length === 0) return null;
  const lone = faces.length === 1 && more === 0 ? faces[0] : null;

  return (
    <div data-championed-by className="mt-4 inline-flex items-center gap-3 py-1 pr-2 text-sm text-gray-600 dark:text-gray-400">
      <span className="font-medium">Championed by</span>
      <span className="flex items-center">
        {faces.map((face, i) => (
          <Face key={face.id} face={face} first={i === 0} />
        ))}
      </span>
      {lone && (
        <ChampionLink href={lone.href} className="font-semibold text-gray-900 hover:underline dark:text-white">
          {lone.name}
        </ChampionLink>
      )}
      {more > 0 && (
        <a href="#catalysts" className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white">
          +{more}
        </a>
      )}
    </div>
  );
}

/** Same height as the row, so the hero does not shift when it streams in. */
export function ChampionedByRowSkeleton() {
  return <div aria-hidden="true" className="mt-4 h-9" />;
}
