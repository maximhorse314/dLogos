import Text from "@/components/ui/atoms/typography/Text";
import { Card, CardContent } from "@/components/ui/card";
import { loadNominationDeepDive } from "../../_lib/loaders";
import type { EntitySectionProps } from "../../_lib/sectionTypes";

/**
 * The Pages route's `deep_dive` case: `components/podcast/DeepDiveSection.tsx`
 * in a Card, only when there are links. Links are its SSR `initialNominationLinks`
 * — the sections RPC's first page (6) of approved `show_on_nomination` links —
 * read here from the page's content bundle (`loadNominationDeepDive`, the same
 * statement as the sections and the discovery footer).
 */

export function truncateDescription(description: string | null | undefined, maxLength = 100): string {
  if (!description) return "";
  if (description.length <= maxLength) return description;
  return description.substring(0, maxLength).trim() + "...";
}

/** The approved links, in order (content tier) — the registry asks it whether there are any. */
export async function deepDiveLinks(model: EntitySectionProps["model"]) {
  const { rows } = await loadNominationDeepDive(model.routeParams.slug, model.routeParams.xHandle);
  return rows.filter((l) => l.status === "approved").sort((a, b) => a.order - b.order);
}

export async function DeepDiveSection({ model }: EntitySectionProps) {
  const links = await deepDiveLinks(model);
  if (links.length === 0) return null;

  return (
    <div className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      <Card>
        <CardContent className="p-6">
          <div className="w-full ">
            <Text variant="h4" className="mb-4">
              Dive deeper:
            </Text>
            <ul className="space-y-2 list-disc list-inside">
              {links.map((link) => (
                <li key={link.id} className="text-base">
                  {/* The Link atom's external branch drops `href` (it destructures it and
                      never forwards it), so the original renders a dead anchor. Same
                      element and classes here, with the href it meant to have. */}
                  <Text
                    as="a"
                    variant="linkS"
                    className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300"
                    {...({ href: link.asset_url, target: "_blank", rel: "noopener noreferrer" } as Record<string, string>)}
                  >
                    {link.description ? truncateDescription(link.description) : link.asset_url}
                  </Text>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
