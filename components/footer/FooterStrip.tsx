import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { formatVotes, initialsOf, type FooterNomination } from "./footerLogic";
import { track } from "./footerTrack";
import s from "./siteFooter.module.css";

/** Enough chips that one copy of the loop is wider than a wide screen. */
const STRIP_MIN_ITEMS = 8;
const STRIP_SECONDS_PER_CHIP = 6;

function Face({ src, name, round }: { src: string | null; name: string; round: boolean }) {
  const [failed, setFailed] = useState(false);
  // An <img> that fails before hydration never fires React's onError (g95).
  const ref = useCallback((node: HTMLImageElement | null) => {
    if (node && node.complete && node.naturalWidth === 0) setFailed(true);
  }, []);
  return (
    <span className={`${s.chipMark} ${round ? s.chipMarkFace : s.chipMarkShow}`}>
      <span className={s.chipMarkGap}>
        {src && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- already proxied, sized by the mark
          <img ref={ref} src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        ) : (
          <span className={s.chipInitials} aria-hidden="true">
            {initialsOf(name)}
          </span>
        )}
      </span>
    </span>
  );
}

function Chip({ nom, hidden }: { nom: FooterNomination; hidden?: boolean }) {
  return (
    <Link
      href={nom.href}
      className={s.chip}
      tabIndex={hidden ? -1 : undefined}
      onClick={() => track("open_nomination", "footer_nomination", nom.href, { element: "strip", votes: nom.votes })}
    >
      <Face src={nom.faceUrl} name={nom.name} round />
      <span className={s.chipArrow} aria-hidden="true">
        »
      </span>
      <Face src={nom.artUrl} name={nom.showName} round={false} />
      <span className={s.chipText}>
        <span className={s.chipName}>{nom.name}</span>
        <span className={s.chipOn}> on </span>
        <span className={s.chipShow}>{nom.showName}</span>
      </span>
      <span className={s.chipVotes}>
        {formatVotes(nom.votes)} {nom.votes === 1 ? "vote" : "votes"}
      </span>
    </Link>
  );
}

/**
 * The Kairon strip: open nominations moving slowly along the footer, in the
 * live band's register (the page's own surface, a gold-to-violet light along
 * the top edge). It stops under the pointer, and off screen. The second copy
 * of the loop exists only so the translate can wrap; it is hidden from
 * assistive tech and the tab order.
 */
export function FooterStrip({ nominations }: { nominations: FooterNomination[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [offscreen, setOffscreen] = useState(true);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setOffscreen(false);
      return;
    }
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting));
    io.observe(node);
    return () => io.disconnect();
  }, []);

  const loop: FooterNomination[] = [];
  while (loop.length < STRIP_MIN_ITEMS) loop.push(...nominations);
  const style = { "--strip-duration": `${loop.length * STRIP_SECONDS_PER_CHIP}s` } as React.CSSProperties;

  return (
    <div ref={ref} className={s.strip} role="region" aria-label="Open nominations" data-offscreen={offscreen ? "" : undefined}>
      <div className={s.stripTrack} style={style}>
        <ul className={s.stripSet}>
          {loop.map((nom, i) => (
            <li key={`${nom.key}:${i}`}>
              <Chip nom={nom} hidden={i >= nominations.length} />
            </li>
          ))}
        </ul>
        <ul className={s.stripSet} aria-hidden="true">
          {loop.map((nom, i) => (
            <li key={`${nom.key}:dup:${i}`}>
              <Chip nom={nom} hidden />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Holds the strip's height while the nominations load, so nothing jumps. */
export function FooterStripPlaceholder() {
  return <div className={s.strip} aria-hidden="true" />;
}
