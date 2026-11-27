import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { CopyIcon, PersonIcon } from "@radix-ui/react-icons";
import { Eye } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAddress } from "@/utils/utils";
import { VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFanCookie";
import type { ViewerDisplay } from "@/app/_shared/lib/viewer/reads";
import { CopyAddressButton } from "../islands/CopyAddressButton";
import { EnterFanViewButton, HideInFanView } from "../islands/ViewAsFan";
import { ViewerAvatar } from "../topbar/ViewerAvatar";

/**
 * The mobile bar's viewer-dependent pieces, from the viewer action's `display` (`viewerSlots.tsx`).
 * Skeletons are shaped like what they replace, in the chrome's skeleton tint
 * (`ProfileChipSkeleton`'s).
 */

const TINT = "bg-gray-200 dark:bg-[#251d3a]";

/** Far right of the phone top bar: the viewer's photo (else their initials), straight to their profile. */
export function BarProfileLink({ display: v }: { display: ViewerDisplay }) {
  // No profile row yet → `/profiles` has no index page; home instead, as production (QA-14).
  const href = v.profileHref === "/profiles" ? "/" : v.profileHref;
  return (
    <SiteLink
      href={href}
      aria-label="Your profile"
      className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
    >
      <ViewerAvatar
        src={v.avatarSrc}
        fallback={v.menuInitials}
        sizePx={32}
        className="h-8 w-8"
        fallbackClassName="bg-gradient-to-br from-violet-500 to-purple-600 text-xs font-semibold text-white"
      />
    </SiteLink>
  );
}

export function BarProfileLinkSkeleton() {
  return <Skeleton className={`mx-1 h-8 w-8 shrink-0 rounded-full ${TINT}`} />;
}

/** Sheet header avatar (MobileMenu: h-12 w-12, two initials). */
export function MenuAvatar({ display: v }: { display: ViewerDisplay }) {
  return (
    <ViewerAvatar
      src={v.avatarSrc}
      fallback={v.menuInitials}
      sizePx={48}
      className="h-12 w-12"
      fallbackClassName="text-lg font-medium"
    />
  );
}

export function MenuAvatarSkeleton() {
  return <Skeleton className={`h-12 w-12 shrink-0 rounded-full ${TINT}`} />;
}

/** Sheet header name (+ the wallet address, tap to copy). */
export function MenuName({ display: v }: { display: ViewerDisplay }) {
  return (
    <>
      <p className="text-lg font-semibold">{v.menuName}</p>
      {v.walletAddress && (
        <CopyAddressButton
          address={v.walletAddress}
          icon={<CopyIcon className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200" />}
        >
          {formatAddress(v.walletAddress)}
        </CopyAddressButton>
      )}
    </>
  );
}

export function MenuNameSkeleton() {
  return <Skeleton className={`mt-1.5 h-5 w-32 rounded-full ${TINT}`} />;
}

/** The nav's Profile row: it needs the username. */
export function MenuProfileRow({ display: v, className }: { display: ViewerDisplay; className: string }) {
  return (
    <SiteLink href={v.profileHref} className={className}>
      <PersonIcon className="mr-3 h-5 w-5" />
      Profile
    </SiteLink>
  );
}

export function MenuRowSkeleton() {
  return <Skeleton className={`h-12 w-full rounded-md ${TINT}`} />;
}

/** The admin's rows; hidden while "View as a fan" is on (the banner is the way back). */
export function MobileAdminRows({ viewAsFan, rowClassName }: { viewAsFan: boolean; rowClassName: string }) {
  return (
    <HideInFanView initial={viewAsFan}>
      <EnterFanViewButton className={rowClassName} data-menu-close>
        <Eye className={ROW_ICON} />
        {VIEW_AS_FAN_COPY.enter}
      </EnterFanViewButton>
    </HideInFanView>
  );
}

const ROW_ICON = "mr-3 h-5 w-5";
