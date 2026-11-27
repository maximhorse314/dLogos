import type { Metadata, Viewport } from "next";
import type { ComponentType, CSSProperties, SVGProps } from "react";
import { getImageProps } from "next/image";
import { ArrowRight, ArrowUpRight, Headphones, HeartHandshake, Lock, Megaphone, Mic, Presentation, Speech, Telescope } from "lucide-react";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { tracked } from "@/app/_shared/primitives/delegated";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { CyclingWord, HERO_WORDS } from "@/app/_shared/islands/CyclingWord";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { isPasswordGatedPath } from "@/constants/passwordGatedPaths";
import { DISCORD_INVITE_URL, INSTAGRAM_URL, LINKEDIN_URL, TIKTOK_URL, X_URL, YOUTUBE_URL } from "@/constants/community";
import { X } from "@/components/ui/atoms/icons/components/X";
import { LinkedIn } from "@/components/ui/atoms/icons/components/LinkedIn";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { TikTok } from "@/components/ui/atoms/icons/components/TikTok";
import { Discord } from "@/components/ui/atoms/icons/components/Discord";
import { LinksEffects } from "./_components/LinksEffects";
import { DesktopField } from "./_components/DesktopField";
import s from "./links.module.css";

/**
 * /links: the one link dLogos hands out, Linktree style. Investors, hosts,
 * guests, fans, sponsors, causes and anyone else get every door on a single page.
 *
 * Static and server-rendered: no reads, no providers (the `(standalone)` group
 * has no layout). Islands: the rotating tagline word, analytics after the page
 * has painted, and on desktop only the discourse-market field around the card
 * (`_components/field`), loaded after `load`.
 */


export const metadata: Metadata = pageMetadata(PAGE_SEO.links);

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf6f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0b16" },
  ],
  colorScheme: "light dark",
};

interface LinkItem {
  /** The `action` the click is captured under. */
  action: string;
  label: string;
  note: string;
  href: string;
  external?: boolean;
  /** Shown when the destination sits behind the site password. */
  locked?: boolean;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** A person gets their face in the gold ring instead of an icon. */
  photo?: string;
}

const LINKS: LinkItem[] = [
  {
    action: "open_investor_deck",
    label: "For Investors",
    note: "Our deck, on DocSend",
    href: "https://docsend.com/view/cjpgeqbddd77scaf",
    external: true,
    icon: Presentation,
  },
  {
    action: "open_host_page",
    label: "For Hosts",
    note: "What dLogos does for your show",
    href: "/for-hosts",
    icon: Mic,
  },
  {
    action: "open_guest_page",
    label: "For Guests",
    // The /for-guests page's own opening line.
    note: "See where your audience wants you",
    href: "/for-guests",
    icon: Speech,
  },
  {
    action: "open_fan_page",
    label: "For Podcast Fans",
    // The fans' page is the landing; the line is the one the site nav gives fans.
    note: "Make your dream episodes come to life",
    href: "/",
    icon: Headphones,
  },
  {
    action: "open_sponsor_page",
    label: "For Sponsors",
    // The /sponsors page's own pitch: a credit, not an ad break.
    note: "Your name on the conversations people ask for",
    href: "/sponsors",
    icon: Megaphone,
  },
  {
    action: "open_beneficiary_page",
    label: "For Beneficiaries",
    // The /for-beneficiaries page's own headline.
    note: "Attach your cause to important conversations",
    href: "/for-beneficiaries",
    icon: HeartHandshake,
  },
  {
    action: "open_vision",
    label: "Vision",
    note: "Where dLogos is headed",
    href: "/vision",
    // Read from the gate's own list, so the lock shows exactly when the page is gated.
    locked: isPasswordGatedPath("/vision"),
    icon: Telescope,
  },
  {
    action: "book_call",
    label: "Book time with Ankit",
    note: "An exploration call, on Cal.com",
    href: "https://cal.com/ankit-dlogos-xyz/exploration",
    external: true,
    photo: "/ankit.jpg",
  },
];

const SOCIALS = [
  { label: "dLogos on X", href: X_URL, Glyph: X },
  { label: "dLogos on LinkedIn", href: LINKEDIN_URL, Glyph: LinkedIn },
  { label: "dLogos on YouTube", href: YOUTUBE_URL, Glyph: YouTube },
  { label: "dLogos on Instagram", href: INSTAGRAM_URL, Glyph: Instagram },
  { label: "dLogos on TikTok", href: TIKTOK_URL, Glyph: TikTok },
  { label: "dLogos on Discord", href: DISCORD_INVITE_URL, Glyph: Discord },
];

const SURFACE = "links_page";

export default function LinksPage() {
  return (
    <main className={s.root}>
      <ArcPattern size={520} className={s.arcs} />
      <div className={s.column} data-links-card="">
        <header className={s.header}>
          {/* The h1 names the brand, so the mark is decorative. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG wrapping a 192px bitmap; the optimizer does not take SVG */}
          <img className={s.mark} src="/dLogos_logo.svg" width={88} height={88} alt="" fetchPriority="high" />
          <h1 className={s.name}>dLogos</h1>
          {/* The footer's rotating line: the first word is in the server HTML. */}
          <p className={s.tagline}>
            <CyclingWord prefix="Make " words={HERO_WORDS} />
            <br />
            conversations happen.
          </p>
        </header>

        <nav aria-label="dLogos links">
          <ul className={s.links}>
            {LINKS.map((link, i) => (
              <li key={link.href} className={s.item} style={{ "--i": String(i) } as CSSProperties}>
                <LinkCard link={link} />
              </li>
            ))}
          </ul>
        </nav>

        <ul className={s.socials} aria-label="dLogos on social media">
          {SOCIALS.map(({ label, href, Glyph }) => (
            <li key={href}>
              <a className={s.social} href={href} target="_blank" rel="noopener" aria-label={label} {...tracked("social", SURFACE)}>
                <Glyph aria-hidden="true" focusable="false" />
              </a>
            </li>
          ))}
        </ul>

        <footer className={s.footer}>
          <SiteLink className={s.home} href="/" {...tracked("open_home", SURFACE)}>
            dlogos.xyz
          </SiteLink>
        </footer>
      </div>
      {/* After the card, so keyboard focus reaches the links before the orbs. */}
      <DesktopField />
      <LinksEffects />
    </main>
  );
}

function LinkCard({ link }: { link: LinkItem }) {
  const Icon = link.icon;
  const Arrow = link.external ? ArrowUpRight : ArrowRight;
  // External doors open a tab so the list stays put; site pages go through
  // SiteLink (a soft <Link> for App Router pages, a plain <a> for /vision).
  const Anchor = link.external ? "a" : SiteLink;
  return (
    <Anchor
      className={s.link}
      href={link.href}
      {...(link.external ? { target: "_blank", rel: "noopener" } : {})}
      {...tracked(link.action, SURFACE)}
    >
      {link.photo ? (
        <span className={s.face}>
          <FacePhoto src={link.photo} />
        </span>
      ) : (
        <span className={s.icon} aria-hidden="true">
          {Icon ? <Icon strokeWidth={1.75} /> : null}
        </span>
      )}
      <span className={s.text}>
        <span className={s.label}>
          {link.label}
          {link.locked ? <Lock className={s.lock} aria-hidden="true" strokeWidth={2} /> : null}
        </span>
        <span className={s.note}>{link.locked ? `${link.note}. Password required.` : link.note}</span>
      </span>
      <Arrow className={`${s.arrow} ${link.external ? s.arrowExternal : ""}`} aria-hidden="true" strokeWidth={1.75} />
    </Anchor>
  );
}

/** A plain `<img>` with the optimizer's srcset: no `next/image` client code on this page. */
function FacePhoto({ src }: { src: string }) {
  // Eager: every row is above the fold on a phone, so lazy only delays it.
  const { props } = getImageProps({ src, alt: "", width: 40, height: 40, sizes: "40px", loading: "eager" });
  // eslint-disable-next-line @next/next/no-img-element -- getImageProps output (alt=""; the label names the person)
  return <img {...props} alt="" />;
}
