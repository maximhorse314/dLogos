import { Medal, Share2 } from "lucide-react";
import { mapTopFansToV3Contributors } from "@/lib/podcast/v3Mappers";
import type { V3Contributor } from "@/lib/podcast/v3Types";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { wellFormed } from "@/app/_shared/lib/text";
import type { SectionProps } from "../../_lib/sectionTypes";
import { dialog } from "../primitives/delegated";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";

/**
 * "Featured Fans" — the server copy of `V3CommunityLeaderboard`: the show's top
 * signers (the page's cached `topFans` read, which the hero's fans card also
 * uses). Like the original, no fans → no section (and `PageEffects` hides the
 * pill), and the avatars are initials only (the original passes no image).
 * Share opens the page's share dialog with the contributor context.
 */

const MEDAL: Record<string, string> = {
  gold: "text-dld-goldInk",
  silver: "text-gray-300",
  bronze: "text-amber-600",
};

function shareAttrs(c: V3Contributor) {
  return dialog("share", {
    context: JSON.stringify({ type: "contributor", name: c.user.name, handle: c.user.handle, points: c.points, rank: c.rank, badge: c.badge }),
  });
}

function Rank({ c, mobile = false }: { c: V3Contributor; mobile?: boolean }) {
  if (c.badge) return <Medal className={`w-5 h-5 ${mobile ? "flex-shrink-0 " : ""}${MEDAL[c.badge] ?? "text-gray-500"}`} />;
  return mobile ? (
    <span className="text-sm font-bold text-gray-400 dark:text-gray-600 w-5 text-center flex-shrink-0">{c.rank}</span>
  ) : (
    <span className="text-sm font-medium text-gray-500">{c.rank}</span>
  );
}

export async function FeaturedFansSection({ model }: SectionProps) {
  const contributors = mapTopFansToV3Contributors(await model.data.topFans());
  if (contributors.length === 0) return null;

  return (
    <SectionShell
      title={model.titleFor("community") ?? "Featured Fans"}
      subtitle={model.subtitleFor("community") ?? "Most active asking questions, suggesting guests, and sharing"}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <div className="hidden sm:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden dark:backdrop-blur-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">#</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Supporter</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Points</th>
              <th className="px-4 py-3 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
            {contributors.map((c) => (
              <tr key={c.rank} className="hover:bg-gray-50 dark:hover:bg-dld-white/[0.02] transition-colors">
                <td className="px-4 py-3">
                  <Rank c={c} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <HexagonVoterAvatar initials={c.user.name.charAt(0)} size="sm" />
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{wellFormed(c.user.name)}</p>
                      <p className="text-xs text-gray-500">{c.user.handle}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-sm font-bold text-dld-violet">{c.points.toLocaleString()}</span>
                </td>
                <td className="px-4 py-3">
                  <button type="button" {...shareAttrs(c)} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1" title="Share">
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sm:hidden space-y-2">
        {contributors.map((c) => (
          <div
            key={c.rank}
            className="flex items-center gap-3 p-3 rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none"
          >
            <Rank c={c} mobile />
            <HexagonVoterAvatar initials={c.user.name.charAt(0)} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{wellFormed(c.user.name)}</p>
            </div>
            <span className="text-sm font-bold text-dld-violet mr-2">{c.points.toLocaleString()}</span>
            <button type="button" {...shareAttrs(c)} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5 flex-shrink-0" title="Share">
              <Share2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </SectionShell>
  );
}
