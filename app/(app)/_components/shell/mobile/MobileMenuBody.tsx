import type { ReactNode } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import {
  DotsHorizontalIcon,
  EnvelopeClosedIcon,
  ExternalLinkIcon,
  MoonIcon,
  PersonIcon,
  SunIcon,
} from "@radix-ui/react-icons";
import { Activity, BarChart3, Compass, HeartIcon, Vote } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DISCORD_INVITE_URL } from "@/constants/community";
import { cn } from "@/utils/utils";
import { ThemeChoiceButton } from "../islands/ChromeControls";
import { MenuProfileRowSlot, MobileAdminRowsSlot } from "../viewerSlots";

/**
 * Production `MobileMenu`'s signed-in nav, server-rendered (the sheet around
 * it is `islands/MobileMenuSheet`, loaded on first open). Production nests a
 * `<Button>` in each `<Link>`; here the link carries the button's classes
 * (same look, valid HTML). The sheet closes on any link click (delegated).
 */

export const MENU_ROW = cn(buttonVariants({ variant: "ghost" }), "w-full justify-start h-12 text-left text-lg");

function Row({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <SiteLink href={href} className={MENU_ROW}>
      {icon}
      {children}
    </SiteLink>
  );
}

function ExternalRow({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  const external = href.startsWith("http");
  return (
    <a
      href={href}
      className={MENU_ROW}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {icon}
      {children}
      <ExternalLinkIcon className="ml-auto h-4 w-4" />
    </a>
  );
}

function Separator() {
  return <div role="none" className="shrink-0 bg-border h-[1px] w-full my-4" />;
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 py-2">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{children}</h3>
    </div>
  );
}

const ICON = "mr-3 h-5 w-5";

export function MobileMenuBody() {
  return (
    <nav className="space-y-1 px-3">
      {/* Admins only: absent for everyone else, so no reserved space. */}
      <MobileAdminRowsSlot rowClassName={MENU_ROW} />
      <MenuProfileRowSlot className={MENU_ROW} />

      {/* The LeftSidebar's order and destinations. */}
      <Row href="/explore" icon={<Compass className={ICON} />}>
        Explore
      </Row>
      <Row href="/nominations" icon={<Vote className={ICON} />}>
        Nominations
      </Row>
      <Row href="/podcasts" icon={<HeartIcon className={ICON} />}>
        Podcasts
      </Row>
      <Row href="/speakers" icon={<PersonIcon className={ICON} />}>
        Speakers
      </Row>
      <Row href="/home" icon={<Activity className={ICON} />}>
        My Activity
      </Row>
      <Row href="/polls" icon={<BarChart3 className={ICON} />}>
        Polls
      </Row>

      <Separator />
      <Heading>Theme</Heading>
      <div className="space-y-1">
        <ThemeChoiceButton value="light" className={MENU_ROW}>
          <SunIcon className={ICON} />
          Light Mode
        </ThemeChoiceButton>
        <ThemeChoiceButton value="dark" className={MENU_ROW}>
          <MoonIcon className={ICON} />
          Dark Mode
        </ThemeChoiceButton>
      </div>


      <Separator />
      <Heading>Community</Heading>
      <ExternalRow
        href="https://twitter.com/dlogos_xyz"
        icon={
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={ICON}>
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        }
      >
        X
      </ExternalRow>
      <ExternalRow href={DISCORD_INVITE_URL} icon={<DiscordIcon />}>
        Discord
      </ExternalRow>

      <Separator />
      <Heading>Legal</Heading>
      <Row href="/privacy" icon={<DotsHorizontalIcon className={ICON} />}>
        Privacy Policy
      </Row>
      <Row href="/terms" icon={<DotsHorizontalIcon className={ICON} />}>
        Terms of Service
      </Row>

      <Separator />
      <Heading>Contact</Heading>
      <ExternalRow href="mailto:team@dlogos.xyz" icon={<EnvelopeClosedIcon className={ICON} />}>
        Email Us
      </ExternalRow>
    </nav>
  );
}

function DiscordIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={ICON}>
      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
    </svg>
  );
}
