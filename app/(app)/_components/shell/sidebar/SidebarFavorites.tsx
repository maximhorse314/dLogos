import { use } from "react";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import type { SidebarFavorite } from "@/app/_shared/lib/viewer/favorites";
import { CollapsedFavorite, ExpandedFavorite } from "./FavoriteItemViews";
import { FavoritesPanel, type FavoriteMeta, type FavoriteViews } from "./FavoritesPanel";

/**
 * "Your Favorites": the browser tier's kept rows at once, or the viewer action's, streamed after the
 * rest of its answer (the slot mounts this inside `<Suspense fallback={<FavoritesSkeleton />}>`).
 * Every row is rendered here, both ways; the panel only filters, sorts and picks collapsed vs
 * expanded.
 */
export function SidebarFavorites({ favorites: given }: { favorites: SidebarFavorite[] | Promise<SidebarFavorite[]> }) {
  const favorites = Array.isArray(given) ? given : use(given);

  const items: FavoriteMeta[] = favorites.map(({ key, type, name, addedAt }) => ({ key, type, name, addedAt }));
  const views: Record<string, FavoriteViews> = {};
  for (const item of favorites) {
    views[item.key] = {
      collapsed: <CollapsedFavorite item={item} />,
      expanded: <ExpandedFavorite item={item} />,
    };
  }

  return <FavoritesPanel items={items} views={views} />;
}

/**
 * The favorites panel's streaming fallback, shaped like both states. It can't
 * know the collapse state (server-rendered, the island owns it), so it draws
 * both and lets the `<aside>`'s `data-state` pick: collapsed → the "+" tile
 * and a column of 32px icons; expanded → the header, filter pills, controls
 * row and list-view rows.
 */
export function FavoritesSkeleton() {
  return (
    <div className="flex-1 flex flex-col overflow-hidden" aria-busy="true" aria-label="Loading favorites">
      <div className="hidden group-data-[state=expanded]/sb:block px-3 py-3 pb-2">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider">
            Your Favorites
          </h3>
          <Bone className="h-6 w-6 rounded" />
        </div>
        <div className="mb-3 flex gap-2 overflow-hidden">
          {[34, 64, 60, 84].map((w) => (
            <Bone key={w} className="h-[30px] flex-shrink-0 rounded-full" style={{ width: w }} />
          ))}
        </div>
        <div className="flex items-center justify-between">
          <Bone className="h-7 w-7 rounded" />
          <Bone className="h-4 w-20 rounded-full" />
        </div>
      </div>

      <div className="flex-1 px-3 pb-3 overflow-hidden">
        <div className="space-y-0.5 group-data-[state=expanded]/sb:hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-center px-2 py-2">
              <Bone className="h-8 w-8 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="hidden group-data-[state=expanded]/sb:block space-y-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-2">
              <Bone className="h-12 w-12 flex-shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Bone className="h-3.5 w-3/4 rounded-full" />
                <Bone className="h-2.5 w-1/2 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
