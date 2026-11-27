import { useState } from "react";
import { Building2, Handshake, Megaphone, Tag } from "lucide-react";
import s from "./field.module.css";
import type { SponsorGlyph, VortexMark } from "./vortexLogic";

/**
 * Copied from `prototypes/vision-2/components/Marks.tsx` (see vortexLogic.ts),
 * minus one effect (see MarkImage).
 *
 * The five participant marks in the house grammar: gold ring for a person,
 * violet plate for a show, teal hexagon for a fan, blue ring for a
 * beneficiary, coral ring for a sponsor. Each is a bordered shape whose inner
 * paper spacer keeps the image off the ring (GoldRingAvatar's recipe), sized
 * by the `--mk` custom property so the vortex can hand each one a size.
 */

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

const KIND_CLASS: Record<VortexMark["kind"], string> = {
  speaker: s.mkGold,
  show: s.mkShow,
  fan: s.mkHex,
  beneficiary: s.mkBlue,
  sponsor: s.mkCoral,
};

const GLYPHS: Record<SponsorGlyph, typeof Handshake> = {
  handshake: Handshake,
  megaphone: Megaphone,
  building: Building2,
  tag: Tag,
};

function MarkImage({ src, alt, initials }: { src: string; alt: string; initials: string }) {
  // A mark's src never changes here (static rosters), so the vision copy's
  // reset-on-src effect is dropped.
  const [broken, setBroken] = useState(false);
  if (broken) return <span className={s.mkFallback}>{initials}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already an optimizer URL (roster.ts thumb)
    <img className={s.mkImg} src={src} alt={alt} decoding="async" draggable={false} onError={() => setBroken(true)} />
  );
}

export function Mark({ mark, size, alt }: { mark: VortexMark; size?: string; alt?: string }) {
  const style = size ? ({ "--mk": size } as React.CSSProperties) : undefined;
  const Glyph = mark.glyph ? GLYPHS[mark.glyph] : null;
  return (
    <div className={`${s.mk} ${KIND_CLASS[mark.kind]}`} style={style} title={mark.name}>
      <div className={s.mkRing}>
        <div className={s.mkInner}>
          {mark.image ? (
            <MarkImage src={mark.image} alt={alt ?? ""} initials={initialsOf(mark.name)} />
          ) : Glyph ? (
            <span className={s.mkFallback} aria-hidden="true">
              <Glyph className={s.mkGlyph} strokeWidth={1.75} />
            </span>
          ) : (
            <span className={s.mkFallback}>{initialsOf(mark.name)}</span>
          )}
        </div>
      </div>
    </div>
  );
}
