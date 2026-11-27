import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import type { ViewerDisplay } from "@/app/_shared/lib/viewer/reads";
import { LazyDropdown } from "../islands/LazyDropdown";
import { SignOutButton } from "../islands/ChromeControls";
import { ViewerAvatar } from "./ViewerAvatar";

const ITEM = "hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer";

/**
 * TopNavbar's profile chip + menu: the avatar, name and links come from the viewer action's
 * `display` (the viewer's `profiles` row, read on the server).
 */
export function ProfileMenu({ display: v }: { display: ViewerDisplay }) {
  return (
    <LazyDropdown
      triggerClassName="flex items-center gap-2 p-1 pr-3 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-full transition-colors"
      triggerLabel="Account menu"
      trigger={
        <>
          <ViewerAvatar src={v.avatarSrc} fallback={v.initial} sizePx={32} className="w-8 h-8" />
          <ChevronDownIcon className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
        </>
      }
      align="end"
      contentClassName="w-64 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]"
      header={
        <div className="p-4 border-b border-gray-200 dark:border-[#3a3152]">
          <p className="font-medium text-gray-700 dark:text-[#a89dba]">{v.fullName}</p>
          <SiteLink
            href={v.profileHref}
            className="text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] transition-colors"
          >
            View profile
          </SiteLink>
        </div>
      }
      itemsClassName="p-2"
      items={[
        {
          // The one door to /pledges in the app chrome; follows the pledging UI gate.
          gate: "pledging-ui",
          node: (
            <SiteLink href="/pledges" className={ITEM}>
              My pledges
            </SiteLink>
          ),
        },
        ...(v.settingsHref
          ? [
              {
                node: (
                  <SiteLink href={v.settingsHref} className={ITEM}>
                    Settings
                  </SiteLink>
                ),
              },
            ]
          : []),
        { separator: true },
        { node: <SignOutButton className={`w-full ${ITEM}`}>Sign out</SignOutButton> },
      ]}
    />
  );
}
