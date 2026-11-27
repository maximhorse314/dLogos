import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Search } from "lucide-react";
import s from "./siteNav.module.css";
import { NavFrame, type NavGroupKey } from "./islands/NavFrame";
import { NavPlacement, type NavTone, type NavVariant } from "./islands/NavPlacement";
import { TopBackButton } from "./islands/TopBackButton";
import {
  NavBarSignIn,
  NavBurger,
  NavMenuGroup,
  NavMobileSheet,
  NavSearchButton,
  NavSignInButton,
  NavStartNomination,
} from "./islands/NavControls";

/**
 * The signed-out top bar — production's `<Nav>` in its
 * "inline" placement (what the Pages nomination page wears signed out), as a
 * Server Component. Markup and classes are copied from
 * `prototypes/delphi-landing/components/Nav.tsx`; every link list, label and
 * panel item is rendered here, and the islands in `./islands/` carry only the
 * state (dropdowns, mobile sheet, scroll/fold sentinels, sign-in, ⌘K search).
 *
 * Signed-out only: the layout mounts it when there's no identity, so "Sign in"
 * is always shown (production hides it once `useAuthState` finds a session).
 * No link prefetches. The dark persona pages (/for-hosts, /for-guests, /for-beneficiaries) mount
 * it themselves, signed out, with `tone="dark"` and `placement="overlay"`.
 */

interface NavDropItem {
  title: string;
  desc: string;
  href: string;
}

const NAV_GROUPS: { key: NavGroupKey; label: string; items: NavDropItem[] }[] = [
  {
    key: "who",
    label: "Who it's for",
    items: [
      // Fans are the landing's audience, so their door is `/` (signed out, the only way this nav renders).
      { title: "Fans", desc: "Make your dream episodes come to life", href: "/" },
      { title: "Hosts", desc: "Grow your show before recording", href: "/for-hosts" },
      { title: "Speakers", desc: "See where you're wanted", href: "/for-guests" },
      // /sponsors and /for-beneficiaries stay live but are internal: shared by link, not listed here
      // or in the footer.
    ],
  },
  {
    key: "resources",
    label: "Resources",
    items: [
      // A bare "#how-it-works" only resolves on the landing; off it (always,
      // here) production points it back at the landing's section.
      { title: "How it works", desc: "Votes, topics, pledges, episode", href: "/#how-it-works" },
      { title: "Blog", desc: "Essays on the future of discourse", href: "/blog" },
      // Signed out, `/` is the landing, and its FAQ is the same block `/faq` renders.
      { title: "FAQ", desc: "Short answers, no fine print", href: "/#faq" },
    ],
  },
];

const PLAIN_LINKS = [
  { label: "Podcasts", href: "/podcasts" },
  { label: "Speakers", href: "/speakers" },
];

const MOBILE_DLOGOS_LINKS = [...PLAIN_LINKS, { label: "Explore", href: "/explore" }];

function DropItems({ items }: { items: NavDropItem[] }) {
  return (
    <>
      {items.map((item) => (
        <SiteLink key={item.title} href={item.href} className={s.dropdownItem}>
          <div className={s.dropdownItemTitle}>{item.title}</div>
          <div className={s.dropdownItemDesc}>{item.desc}</div>
        </SiteLink>
      ))}
    </>
  );
}

/** Where the bar sits (over the page or in the flow) follows the path (`NavPlacement`)
 *  unless the page says; `tone="dark"` is the bar for a dark page. */
export function SiteNav({ tone, placement }: { tone?: NavTone; placement?: NavVariant } = {}) {
  return (
    <NavPlacement tone={tone} variant={placement}>
      <NavFrame>
        <nav aria-label="Main" className={s.navInner}>
          {/* Phones, on a page whose section nav sits at the bottom: back first (`TopBackButton`). */}
          <TopBackButton />
          <NavBurger />

          <div className={s.navLeft}>
            {NAV_GROUPS.map((group) => (
              <NavMenuGroup key={group.key} groupKey={group.key} label={group.label}>
                <DropItems items={group.items} />
              </NavMenuGroup>
            ))}
            {PLAIN_LINKS.map((link) => (
              <SiteLink key={link.label} href={link.href} className={s.navLink}>
                {link.label}
              </SiteLink>
            ))}
          </div>

          <SiteLink href="/" className={s.wordmark}>
            dLogos
          </SiteLink>

          <div className={s.navRight}>
            {/* data-track-* → landing.ctaClicked, fired by NavFrame's delegated handler. */}
            <SiteLink href="/explore"
              className={s.navLink}
              data-track-action="explore"
              data-track-surface="nav"
            >
              Explore
            </SiteLink>
            <NavSearchButton>
              <Search size={19} aria-hidden="true" />
            </NavSearchButton>
            <NavBarSignIn />
          </div>
        </nav>

        <NavMobileSheet>
          {/* Ungrouped top-level destinations and Sign in first, no eyebrow, so
              Sign in is above the fold at 390px (QA-19); the CTAs go last. */}
          <div>
            {MOBILE_DLOGOS_LINKS.map((link) => (
              <SiteLink key={link.label} href={link.href} className={s.dropdownItem}>
                <div className={s.dropdownItemTitle}>{link.label}</div>
              </SiteLink>
            ))}
            <NavSignInButton
              surface="mobile_nav"
              className={s.dropdownItem}
              style={{ width: "100%", textAlign: "left" }}
            >
              <div className={s.dropdownItemTitle}>Sign in</div>
            </NavSignInButton>
          </div>

          {NAV_GROUPS.map((group) => (
            <div key={group.key}>
              <span className={s.mobileGroupLabel}>{group.label}</span>
              <DropItems items={group.items} />
            </div>
          ))}

          <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
            <NavStartNomination />
            <SiteLink href="/explore"
              className={s.btnSecondary}
              style={{ width: "100%" }}
              data-track-action="explore"
              data-track-surface="mobile_nav"
            >
              Explore hot nominations
            </SiteLink>
          </div>
        </NavMobileSheet>
      </NavFrame>
    </NavPlacement>
  );
}
