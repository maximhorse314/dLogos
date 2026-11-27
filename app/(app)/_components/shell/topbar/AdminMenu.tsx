import { ChevronDownIcon } from "@radix-ui/react-icons";
import { Settings } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/utils/utils";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFanCookie";
import { LazyDropdown } from "../islands/LazyDropdown";
import { EnterFanViewButton } from "../islands/ViewAsFan";

const ITEM = "hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer";

/**
 * TopNavbar's Admin menu (dLogos staff only — the layout's `isAdmin`; hidden in
 * "View as a fan", which it turns on): the /admin dashboard (mounted as is, legacy/to-port/README.md)
 * and "View as a fan". The prototypes are offline until ported, so the menu does not link them.
 */
export function AdminMenu() {
  return (
    <LazyDropdown
      triggerClassName={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        "font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] gap-1",
      )}
      trigger={
        <>
          <Settings className="w-4 h-4" />
          Admin
          <ChevronDownIcon className="w-3 h-3" />
        </>
      }
      align="start"
      contentClassName="w-48 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]"
      items={[
        {
          node: (
            <SiteLink href="/admin" className={ITEM}>
              Dashboard
            </SiteLink>
          ),
        },
        { node: <EnterFanViewButton className={ITEM}>{VIEW_AS_FAN_COPY.enter}</EnterFanViewButton> },
      ]}
    />
  );
}
