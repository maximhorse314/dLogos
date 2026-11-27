import Link from "next/link";
import { useState } from "react";
import s from "./vision.module.css";
import { CONTACT_EMAIL, NAV, RIPPLE } from "./copy";

/**
 * The close: one quiet ripple, three rings breathing outward from the centre
 * on their own, and a fresh burst wherever the reader clicks the field. The
 * two CTAs lead back into the product and to Ankit.
 */
export function RippleSection() {
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number }[]>([]);
  const burst = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const id = Date.now();
    setBursts((b) => [...b.slice(-3), { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
    window.setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 1800);
  };
  return (
    <section className={s.ripple} onClick={burst}>
      <div className={s.rippleRings} aria-hidden="true">
        <span className={s.rippleRing} />
        <span className={s.rippleRing} />
        <span className={s.rippleRing} />
        {bursts.map((b) => (
          <span key={b.id} className={s.rippleBurst} style={{ left: b.x, top: b.y }} />
        ))}
      </div>
      <div className={`${s.container} ${s.rippleInner}`}>
        <h2 className={s.rippleTitle}>{RIPPLE.title}</h2>
        <p className={s.rippleSub}>{RIPPLE.sub}</p>
        <div className={s.ctaRow}>
          <Link href="/explore" className={s.btnPrimary} onClick={(e) => e.stopPropagation()}>
            {NAV.start}
          </Link>
          <a href={`mailto:${CONTACT_EMAIL}`} className={s.btnGhost} onClick={(e) => e.stopPropagation()}>
            {NAV.contact}
          </a>
        </div>
      </div>
    </section>
  );
}
