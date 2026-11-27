import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ExitIcon, HamburgerMenuIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import Grid from "@/components/ui/atoms/grid/Grid";
import { cn } from "@/utils/utils";
import { SignOutButton } from "./islands/ChromeControls";
import { MobileMenuTrigger } from "./islands/MobileMenu";
import { TopBackButton } from "./islands/TopBackButton";
import { MENU_ROW, MobileMenuBody } from "./mobile/MobileMenuBody";
import { BarProfileLinkSlot, MenuAvatarSlot, MenuNameSlot } from "./viewerSlots";

/**
 * The signed-in bar below md, as a Server Component: the menu and the wordmark on the left, the
 * viewer's avatar on the right, straight to their profile. Getting around, search included, is the
 * bottom tabs' (`MobileTabBar`: Discover, Nominate, Search, Notifications); on a page that pins its
 * section nav to the bottom (a pushed screen), a back arrow leads the bar (`TopBackButton`). The
 * hamburger opens the menu sheet (`MobileMenu`): Profile, the other indexes, theme, community,
 * legal, sign out.
 *
 * - Server: the bar, the menu's nav rows (handed to the sheet as children).
 * - Viewer slots (a skeleton until the viewer action answers): the avatar link (photo, else
 *   initials), the sheet's avatar / name / Profile row.
 * - Client: the hamburger (sheet loaded via next/dynamic on the first tap), the theme rows, Sign out.
 *
 * NOT sticky, unlike production. Production's `sticky` never engaged (its
 * wrapper is only as tall as the bar); the bar stayed put because the page
 * scrolled inside `<main class="h-screen overflow-y-auto">`. This tree
 * scrolls the document, and the page's mobile sticky headers sit at `top-0`,
 * so a pinned bar would cover them. No link prefetches.
 */
export function SiteMobileBar() {
  return (
    <div className="md:hidden">
      <nav className="bg-white dark:bg-[#0e0b16] relative z-40">
        <Grid
          width="contained"
          className="border-b border-gray-200 dark:border-[#251d3a] w-full lg:hidden bg-white dark:bg-[#0e0b16] block"
        >
          <div className="flex justify-between items-center h-14 md:col-span-12 col-span-2">
            <div className="flex flex-shrink-0 items-center gap-1 text-gray-900 dark:text-white">
              {/* Only on a page whose section nav sits at the bottom. */}
              <TopBackButton />
              <MobileMenuTrigger
                triggerClassName={cn(buttonVariants({ variant: "ghost" }), "p-2 h-auto")}
                icon={<HamburgerMenuIcon className="h-5 w-5" />}
                header={{
                  avatar: <MenuAvatarSlot />,
                  name: <MenuNameSlot />,
                }}
                footer={
                  <SignOutButton className={MENU_ROW}>
                    <ExitIcon className="mr-3 h-5 w-5" />
                    Sign out
                  </SignOutButton>
                }
              >
                <MobileMenuBody />
              </MobileMenuTrigger>
              <SiteLink href="/" className="flex items-center gap-2 h-8">
                {/* The landing wordmark (Author 350 at 23px), as production. */}
                <span
                  className="text-gray-900 dark:text-white"
                  style={{ fontFamily: "Author, sans-serif", fontWeight: 350, fontSize: 23, letterSpacing: "-0.02em" }}
                >
                  dLogos
                </span>
              </SiteLink>
            </div>

            <BarProfileLinkSlot />
          </div>
        </Grid>
      </nav>
    </div>
  );
}
