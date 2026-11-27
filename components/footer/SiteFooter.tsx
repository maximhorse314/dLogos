import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

import { Icon } from "@/components/ui/atoms/icons/Icon";
import {
  DISCORD_INVITE_URL,
  INSTAGRAM_URL,
  LINKEDIN_URL,
  TIKTOK_URL,
  X_URL,
  YOUTUBE_URL,
} from "@/constants/community";
import { CyclingWord, HERO_WORDS } from "@/prototypes/delphi-landing/components/CyclingWord";

import { Constellation } from "./Constellation";
import { FooterNewsletter } from "./FooterNewsletter";
import { FooterStrip, FooterStripPlaceholder } from "./FooterStrip";
import { FOOTER_COLUMNS, LEGAL_LINKS, type FooterNomination } from "./footerLogic";
import { track } from "./footerTrack";
import { useFooterNominations } from "./useFooterNominations";
import s from "./siteFooter.module.css";

/** Telegram is deliberately absent (Ankit, 2026-09-29). */
const SOCIALS = [
  { label: "dLogos on X", href: X_URL, icon: "x" },
  { label: "dLogos on YouTube", href: YOUTUBE_URL, icon: "youtube" },
  { label: "dLogos on TikTok", href: TIKTOK_URL, icon: "tiktok" },
  { label: "dLogos on Instagram", href: INSTAGRAM_URL, icon: "instagram" },
  { label: "dLogos on LinkedIn", href: LINKEDIN_URL, icon: "linkedin" },
  { label: "dLogos on Discord", href: DISCORD_INVITE_URL, icon: "discord" },
] as const;

function FooterLinkItem({ label, href, external }: { label: string; href: string; external?: boolean }) {
  const onClick = () => track("footer_navigation", "footer", href, { label });
  if (external) {
    return (
      <a className={s.link} href={href} target="_blank" rel="noreferrer" onClick={onClick}>
        {label}
      </a>
    );
  }
  return (
    <Link className={s.link} href={href} onClick={onClick}>
      {label}
    </Link>
  );
}

/**
 * The page may scroll the window, AppShell's <main>, or AppLayout's
 * #app-scroll-container, depending on route and viewport. Scroll whichever
 * one actually holds this footer.
 */
function scrollToTop(from: HTMLElement) {
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  let el: HTMLElement | null = from.parentElement;
  while (el) {
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight) {
      el.scrollTo({ top: 0, behavior });
      return;
    }
    el = el.parentElement;
  }
  window.scrollTo({ top: 0, behavior });
}

type FooterState = { status: "loading" } | { status: "ready"; nominations: FooterNomination[] };

function FooterView({ state, footerRef }: { state: FooterState; footerRef?: React.RefObject<HTMLElement | null> }) {
  const nominations = useMemo(() => (state.status === "ready" ? state.nominations : []), [state]);
  // Names the strip already carries stay out of the constellation.
  const exclude = useMemo(() => nominations.flatMap((n) => [n.name, n.showName]), [nominations]);
  const ownRef = useRef<HTMLElement>(null);
  const ref = footerRef ?? ownRef;

  // Computed on the client too; suppressHydrationWarning covers a page
  // prerendered in one year and served in the next (g116).
  const year = new Date().getFullYear();

  return (
    <footer ref={ref} className={s.footer} data-site-footer="">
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
              <Link
                href="/explore"
                className={s.btnPrimary}
                onClick={() => track("explore", "footer", "/explore", { label: "Explore nominations" })}
              >
                Explore nominations
              </Link>
              <Link
                href="/podcasters"
                className={s.btnSecondary}
                onClick={() => track("footer_navigation", "footer", "/podcasters", { label: "For podcasters" })}
              >
                For podcasters
              </Link>
            </div>
          </div>
          <Constellation exclude={exclude} />
        </div>
      </section>

      {state.status === "loading" ? (
        <FooterStripPlaceholder />
      ) : nominations.length ? (
        <FooterStrip nominations={nominations} />
      ) : null}

      <div className={s.inner}>
        <div className={s.links}>
          <div className={s.brand}>
            {/* The same Author wordmark the top nav carries, so the page opens
                and closes on one logo. */}
            <Link href="/" className={s.wordmark} onClick={() => track("footer_navigation", "footer", "/", { label: "Wordmark" })}>
              dLogos
            </Link>
            <p className={s.tagline}>
              <CyclingWord prefix="Make " words={HERO_WORDS} />
              <br />
              dialogues happen.
            </p>
            <ul className={s.socials}>
              {SOCIALS.map((social) => (
                <li key={social.icon}>
                  <a
                    className={s.social}
                    href={social.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={social.label}
                    onClick={() => track("footer_navigation", "footer", social.href, { label: social.label })}
                  >
                    <Icon variant={social.icon} aria-hidden="true" focusable="false" />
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

          <FooterNewsletter />
        </div>

        <div className={s.bottom}>
          <p suppressHydrationWarning>© {year} dLogos, PBC. All rights reserved.</p>
          <div className={s.bottomEnd}>
            <ul className={s.legal}>
              {LEGAL_LINKS.map((link) => (
                <li key={link.label}>
                  <FooterLinkItem {...link} />
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={s.toTop}
              aria-label="Back to top"
              onClick={() => {
                if (ref.current) scrollToTop(ref.current);
                track("footer_navigation", "footer", "#top", { label: "Back to top" });
              }}
            >
              <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

function useNearViewport(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "900px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [ref]);
  return near;
}

function LiveSiteFooter() {
  const ref = useRef<HTMLElement>(null);
  const near = useNearViewport(ref);
  const { data, isError, isSuccess } = useFooterNominations(near);

  const state: FooterState = useMemo(
    () =>
      isSuccess ? { status: "ready", nominations: data } : isError ? { status: "ready", nominations: [] } : { status: "loading" },
    [data, isError, isSuccess],
  );

  return <FooterView footerRef={ref} state={state} />;
}

/**
 * The one footer, on every page, signed in or out. Pass `nominations` when the
 * page already holds them (the landing page renders them server-side); without
 * it the footer reads the admin-pinned nominations itself once it nears view.
 */
export function SiteFooter({ nominations }: { nominations?: FooterNomination[] }) {
  const state = useMemo<FooterState | null>(
    () => (nominations ? { status: "ready", nominations } : null),
    [nominations],
  );
  if (state) return <FooterView state={state} />;
  return <LiveSiteFooter />;
}
