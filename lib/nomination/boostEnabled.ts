import type { PodcastPageConfig } from "@/interfaces/podcast";

/**
 * IS THIS SHOW TAKING BOOSTS?
 *
 * ON UNLESS TURNED OFF. `boost_enabled` shipped as opt-in (BLD-2138), so every page config
 * written before the flag existed — and every nomination seeded since without it — read as
 * "this show does not take boosts", which was never a decision anyone made. Boosting is
 * part of what a nomination page offers now, so an ABSENT flag means no preference was
 * expressed and the answer is yes. Only an explicit `false` hides it.
 *
 * ONE READER FOR EVERY SURFACE. The guest page asked this question in four places with the
 * expression written out each time, and the admin toggle asked it with the opposite
 * default — a switch reading "off" above a page that was taking boosts describes somebody
 * else's screen. The precedence is the argument order: an unsaved local edit answers before
 * the stored config does.
 */
export function boostEnabledFor(
  ...configs: Array<Pick<PodcastPageConfig, "boost_enabled"> | null | undefined>
): boolean {
  for (const config of configs) {
    if (typeof config?.boost_enabled === "boolean") return config.boost_enabled;
  }
  return true;
}
