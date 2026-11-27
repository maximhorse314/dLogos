import Image from "next/image";
import type { FanFace } from "../_lib/types";
import s from "./sponsors.module.css";

/**
 * The page's marks, the house shapes: a gold ring for a person, a violet
 * plate for a show, a teal hex for a fan. Hook-free, so the server sections
 * and the estimator island draw the same markup. The initials sit under the
 * photo, and a photo that fails is hidden (`ImageFallbacks`), so the initials
 * show instead of a broken-image icon.
 * Decorative: the names they stand for are always in the text beside them.
 */

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** `size` is the photo's request width; `fluid` leaves the drawn size to the stylesheet (a breakpoint can change it). */
interface MarkProps {
  initials: string;
  image: string | null;
  size: number;
  fluid?: boolean;
}

const sizeVar = (size: number, fluid?: boolean) => (fluid ? undefined : ({ "--size": `${size}px` } as Vars));

export function Ring({ initials, image, size, fluid }: MarkProps) {
  return (
    <span className={s.ring} style={sizeVar(size, fluid)} aria-hidden="true">
      <span className={s.markInner}>
        {initials}
        {image && (
          <Image className={s.markImg} src={image} alt="" width={size} height={size} sizes={`${size}px`} quality={75} />
        )}
      </span>
    </span>
  );
}

export function Plate({ initials, image, size, fluid }: MarkProps) {
  return (
    <span className={s.plate} style={sizeVar(size, fluid)} aria-hidden="true">
      <span className={s.markInner}>
        {initials}
        {image && (
          <Image className={s.markImg} src={image} alt="" width={size} height={size} sizes={`${size}px`} quality={75} />
        )}
      </span>
    </span>
  );
}

export function FanHexes({ fans }: { fans: FanFace[] }) {
  return (
    <span className={s.hexStack} aria-hidden="true">
      {fans.map((fan, i) => (
        <span key={fan.image || i} className={s.hex}>
          <span className={s.hexInner}>
            {fan.initials}
            {fan.image && <Image className={s.hexImg} src={fan.image} alt="" width={28} height={30} sizes="28px" quality={75} />}
          </span>
        </span>
      ))}
    </span>
  );
}
