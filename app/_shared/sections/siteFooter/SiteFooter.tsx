import { Suspense } from "react";
import { getImageProps } from "next/image";
import { ArrowUp } from "lucide-react";
import { artThumb } from "@/lib/landing/imageUrls";
import { renderableImage } from "@/lib/images/renderable";
import { DISCORD_INVITE_URL, INSTAGRAM_URL, LINKEDIN_URL, TIKTOK_URL, X_URL, YOUTUBE_URL } from "@/constants/community";
import { X } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { TikTok } from "@/components/ui/atoms/icons/components/TikTok";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { LinkedIn } from "@/components/ui/atoms/icons/components/LinkedIn";
import { Discord } from "@/components/ui/atoms/icons/components/Discord";
import { SiteLink } from "../../primitives/SiteLink";
import { MARK_REQUEST_PX } from "../../primitives/AvatarPhoto";
import { skeletonId, skeletonTarget } from "../../primitives/SectionSkeleton";
import { tracked } from "../../primitives/delegated";
import { CyclingWord, HERO_WORDS } from "../../islands/CyclingWord";
import {
  FOOTER_COLUMNS,
  LEGAL_LINKS,
  formatVotes,
  initialsOf,
  withoutNames,
  type FooterLink,
  type FooterNominationItem,
} from "./footerLogic";
import { ORBITS, SKY } from "./orbit";
import { loadFooterNominations, loadSkyPool } from "./loaders";
import { subscribeNewsletter } from "./actions";
import { NewsletterFields } from "./NewsletterFields";
import { FooterEffects } from "./islands/FooterEffects";
import { LazySky } from "./islands/LazySky";
import { LazyNewsletter } from "./islands/LazyNewsletter";
import { StripLoop } from "./islands/StripLoop";
import s from "./siteFooter.module.css";

export type { FooterNominationItem } from "./footerLogic";

/**
 * THE SITE FOOTER — the one footer every App Router page with the app shell
 * wears (`components/footer/SiteFooter` as a Server Component; the Pages tree
 * wears that one). Mounted once, by `AppShell` (the `(app)` layout), under
 * every page and identical on all of them; no `(app)` page mounts its own. The
 * `(standalone)` pages (`/nominate`, `/spin`, `/swipe`, …) wear none, except
 * `/for-hosts` and `/for-guests`, which have no shell and mount it inside
 * their own `.dark` root.
 *
 * Top to bottom: the statement beside a constellation of trending speakers and
 * shows, the Kairon strip of pinned nominations, the links and the Art of
 * Dialogos signup, the legal line.
 *
 * Everything is server markup except five islands: `FooterEffects` (tracking,
 * back to top, strip pause; eager and tiny), `CyclingWord`, `StripLoop` (lays
 * the strip's server-rendered chips into its loop), and two lazy ones
 * whose code is fetched only when the footer nears the viewport — the
 * constellation's `Riders` and the signup's `NewsletterForm`. The strip and the
 * constellation stream in their own `<Suspense>`, so a cold read never holds
 * the page. Every image goes through the optimizer at its drawn size.
 */
/** The build's year: the footer is static shell, rebuilt every deploy (docs/playbooks/caching.md §2). */
const COPYRIGHT_YEAR = new Date().getFullYear();

export function SiteFooter() {
  return (
    <footer className={s.footer} data-site-footer="">
      <FooterEffects />
      <section className={s.band} aria-label="Start with a nomination">
        <div className={`${s.inner} ${s.bandInner}`}>
          <div className={s.statement}>
            <h2 className={s.headline}>
              The best conversations{" "}
              <span className={s.headlineMuted}>
                haven&apos;t happened yet<span className={s.headlineDot}>.</span>
              </span>
            </h2>
            <div className={s.ctaRow}>
              <SiteLink
                href="/explore"
                className={s.btnPrimary}
                {...tracked("explore", "footer", { label: "Explore nominations" })}
              >
                Explore nominations
              </SiteLink>
              <SiteLink
                href="/for-hosts"
                className={s.btnSecondary}
                {...tracked("footer_navigation", "footer", { label: "For hosts" })}
              >
                For hosts
              </SiteLink>
            </div>
          </div>
          <Suspense fallback={<StillSky />}>
            <Sky />
          </Suspense>
        </div>
      </section>

      {/* The fallback is the strip's own box (60px), so the footer below never moves. */}
      <Suspense fallback={<div className={s.strip} {...skeletonId("footer-strip")} aria-hidden="true" />}>
        <Strip />
      </Suspense>

      <div className={s.inner}>
        <div className={s.links}>
          <div className={s.brand}>
            {/* The same Author wordmark the top nav carries, so the page opens
                and closes on one logo. */}
            <SiteLink href="/" className={s.wordmark} {...tracked("footer_navigation", "footer", { label: "Wordmark" })}>
              dLogos
            </SiteLink>
            <p className={s.tagline}>
              <CyclingWord prefix="Make " words={HERO_WORDS} />
              <br />
              dialogues happen.
            </p>
            <ul className={s.socials}>
              {SOCIALS.map(({ label, href, Glyph }) => (
                <li key={href}>
                  <a
                    className={s.social}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={label}
                    {...tracked("footer_navigation", "footer", { label })}
                  >
                    <Glyph aria-hidden="true" focusable="false" />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <nav key={col.title} className={s.col} aria-label={col.title}>
              <p className={s.colTitle}>{col.title}</p>
              <ul className={s.colList}>
                {col.links.map((link) => (
                  <li key={link.label}>
                    <FooterLinkItem {...link} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          <div className={s.news}>
            <p className={s.newsTitle}>
              Subscribe to the <em>Art of Dialogos</em>
            </p>
            <p className={s.newsSub}>Weekly conversations shaping the world.</p>
            <LazyNewsletter>
              <NewsletterFields action={subscribeNewsletter.bind(null, null)} />
            </LazyNewsletter>
          </div>
        </div>

        <div className={s.bottom}>
          <p>© {COPYRIGHT_YEAR} dLogos, PBC. All rights reserved.</p>
          <div className={s.bottomEnd}>
            <ul className={s.legal}>
              {LEGAL_LINKS.map((link) => (
                <li key={link.label}>
                  <FooterLinkItem {...link} />
                </li>
              ))}
            </ul>
            <button type="button" className={s.toTop} aria-label="Back to top" data-footer-top="">
              <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

/** Telegram is deliberately absent (Ankit, 2026-09-29). */
const SOCIALS = [
  { label: "dLogos on X", href: X_URL, Glyph: X },
  { label: "dLogos on YouTube", href: YOUTUBE_URL, Glyph: YouTube },
  { label: "dLogos on TikTok", href: TIKTOK_URL, Glyph: TikTok },
  { label: "dLogos on Instagram", href: INSTAGRAM_URL, Glyph: Instagram },
  { label: "dLogos on LinkedIn", href: LINKEDIN_URL, Glyph: LinkedIn },
  { label: "dLogos on Discord", href: DISCORD_INVITE_URL, Glyph: Discord },
];

function FooterLinkItem({ label, href, external }: FooterLink) {
  const attrs = tracked("footer_navigation", "footer", { label });
  if (external) {
    return (
      <a className={s.link} href={href} target="_blank" rel="noreferrer" {...attrs}>
        {label}
      </a>
    );
  }
  return (
    <SiteLink className={s.link} href={href} {...attrs}>
      {label}
    </SiteLink>
  );
}

/* ── The constellation ───────────────────────────────────────────────── */

/** The halo, the rings and the wordmark at the center: static, drawn at once. */
function SkyFrame() {
  return (
    <>
      <span className={s.halo} />
      <svg className={s.rings} viewBox={`0 0 ${SKY.w} ${SKY.h}`} aria-hidden="true" focusable="false">
        <defs>
          {/* Faint at the back of each ring, firmer at the front. */}
          <linearGradient id="site-footer-ring" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className={s.ringBack} />
            <stop offset="1" className={s.ringFront} />
          </linearGradient>
        </defs>
        <g transform={`rotate(${SKY.tiltDeg} ${SKY.cx} ${SKY.cy})`}>
          {ORBITS.map((o) => (
            <ellipse key={o.rx} cx={SKY.cx} cy={SKY.cy} rx={o.rx} ry={o.ry} />
          ))}
        </g>
      </svg>
      {/* The center of the sky is the brand: the header's own wordmark. */}
      <span className={s.coreMark}>dLogos</span>
    </>
  );
}

function StillSky() {
  return (
    <div className={s.sky} aria-hidden="true">
      <SkyFrame />
    </div>
  );
}

/** The riders' pool, minus the names the strip below already carries. */
async function Sky() {
  const [pool, nominations] = await Promise.all([loadSkyPool(), loadFooterNominations()]);
  return (
    <LazySky pool={withoutNames(pool, nominations.flatMap((n) => [n.name, n.showName]))}>
      <SkyFrame />
    </LazySky>
  );
}

/* ── The Kairon strip ────────────────────────────────────────────────── */

/** Enough chips that one copy of the loop is wider than a wide screen. */
const STRIP_MIN_ITEMS = 8;
const STRIP_SECONDS_PER_CHIP = 6;
/** Marks are drawn at 22px, asked at the page's one small-mark width, so a face the page also shows is one request. */
const MARK_PX = MARK_REQUEST_PX;

function markImage(url: string) {
  if (!url) return null;
  const { props } = getImageProps({ src: url, alt: "", width: MARK_PX, height: MARK_PX });
  return props;
}

function faceUrl(raw: string): string {
  return renderableImage(raw, "person") ?? "";
}

function Mark({ url, name, round }: { url: string; name: string; round: boolean }) {
  const img = markImage(url);
  return (
    <span className={`${s.chipMark} ${round ? s.chipMarkFace : s.chipMarkShow}`}>
      <span className={s.chipMarkGap}>
        <span className={s.chipPic}>
          <span className={s.chipInitials} aria-hidden="true">
            {initialsOf(name)}
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element -- getImageProps: optimizer URLs, lazy */}
          {img ? <img {...img} alt="" /> : null}
        </span>
      </span>
    </span>
  );
}

function Chip({ nom, hidden }: { nom: FooterNominationItem & { face: string; art: string }; hidden?: boolean }) {
  return (
    <SiteLink
      href={nom.href}
      className={s.chip}
      tabIndex={hidden ? -1 : undefined}
      {...tracked("open_nomination", "footer_nomination", {
        element: "strip",
        intent: "vote",
        nominee_x_handle: nom.handle,
        podcast_slug: nom.showSlug,
        vote_count: nom.votes,
      })}
    >
      <Mark url={nom.face} name={nom.name} round />
      <span className={s.chipArrow} aria-hidden="true">
        »
      </span>
      <Mark url={nom.art} name={nom.showName} round={false} />
      <span className={s.chipText}>
        <span className={s.chipName}>{nom.name}</span>
        <span className={s.chipOn}> on </span>
        <span className={s.chipShow}>{nom.showName}</span>
      </span>
      <span className={s.chipVotes}>
        {formatVotes(nom.votes)} {nom.votes === 1 ? "vote" : "votes"}
      </span>
    </SiteLink>
  );
}

/**
 * The pinned nominations as a slow CSS marquee, paused on hover, focus and off
 * screen. Each nomination's chip is rendered once in the tab order and once out
 * of it; `StripLoop` repeats them into the loop and its wrap copy, so the RSC
 * payload carries each chip once, not every chip the marquee draws.
 */
async function Strip() {
  const nominations = (await loadFooterNominations()).map((n) => ({
    ...n,
    face: faceUrl(n.imageUrl),
    art: n.showImageUrl ? artThumb(n.showImageUrl, 160) : "",
  }));
  if (!nominations.length) return null;
  const fill = Math.ceil(STRIP_MIN_ITEMS / nominations.length) * nominations.length;
  const style = { "--strip-duration": `${fill * STRIP_SECONDS_PER_CHIP}s` } as React.CSSProperties;

  return (
    <div className={s.strip} {...skeletonTarget("footer-strip")} role="region" aria-label="Open nominations">
      <StripLoop
        chips={nominations.map((nom) => <Chip key={nom.href} nom={nom} />)}
        copies={nominations.map((nom) => <Chip key={nom.href} nom={nom} hidden />)}
        fill={fill}
        style={style}
      />
    </div>
  );
}
