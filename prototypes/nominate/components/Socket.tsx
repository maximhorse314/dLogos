import type { ReactNode, RefObject } from "react";
import { X } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Art } from "./Art";
import { TeaserLayer } from "./SocketTeaser";
import type { ShuffleFrame } from "./shuffle";

interface SocketProps {
  kind: "speaker" | "show";
  /** The chosen mark, or null while the socket is still a target. */
  filled: { src: string; name: string; initials: string } | null;
  /** True when this is the socket the fan is expected to fill next. */
  active: boolean;
  /** Plays the settle beat for one render after a mark lands. */
  landing: boolean;
  label: string;
  onSelect: () => void;
  onClear: () => void;
  /** The element the flier aims at, so the clone lands exactly on the mark. */
  shapeRef: RefObject<HTMLSpanElement | null>;
  /** True while a tile from THIS side's rail is being dragged. */
  dropReady?: boolean;
  /** True while that tile is actually over this socket. */
  dropOver?: boolean;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (e: React.DragEvent) => void;
  /**
   * This side's image of the pair the EMPTY sockets are rotating through
   * (useTeaserRotation), faded in over the "?". Absent: the plain "?".
   */
  teaser?: { src: string | null; visible: boolean };
  /**
   * The face a Shuffle is flickering through (useShuffle), shown over
   * whatever the socket holds until the shuffle commits the real pick.
   * A plain <img> rather than Art: the frames are the rails' own, already
   * loaded tiles, and Art's skeleton would blink on every swap.
   */
  spin?: ShuffleFrame | null;
  /**
   * This side's Lock (SocketLock), right under the name. A sibling of the pick
   * button, never inside it: a button cannot hold a button.
   */
  lock?: ReactNode;
}

/**
 * One half of the pairing. A person is a dome and a show is a plate: the two
 * shapes are this design language's whole grammar for "who" versus "which
 * room", so an empty socket already tells you what belongs in it.
 */
export function Socket({
  kind,
  filled,
  active,
  landing,
  label,
  onSelect,
  onClear,
  shapeRef,
  dropReady = false,
  dropOver = false,
  onDragOver,
  onDragLeave,
  onDrop,
  teaser,
  spin = null,
  lock,
}: SocketProps) {
  const shapeClass = kind === "speaker" ? s.socketFace : s.socketShow;
  const classes = [s.socket, shapeClass];
  if (active) classes.push(s.socketActive);
  if (filled) classes.push(s.socketFilled);
  if (landing) classes.push(s.socketLand);
  if (dropReady) classes.push(s.socketDropReady);
  if (dropOver) classes.push(s.socketDropOver);

  return (
    <div
      className={classes.join(" ")}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={filled ? `${label}: ${filled.name}. Choose a different one.` : label}
      >
        <span className={s.socketShape} ref={shapeRef}>
          {spin ? (
            spin.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={spin.src} alt="" aria-hidden="true" />
            ) : (
              <span className={s.tileFallback}>{spin.initials}</span>
            )
          ) : filled ? (
            // Keyed on the image: Art keeps its failed/loaded state, and one
            // broken photo must not leave every later pick on initials.
            <Art key={filled.src} src={filled.src} alt="" name={filled.initials} />
          ) : (
            <TeaserLayer src={teaser?.src ?? null} visible={teaser?.visible ?? false} />
          )}
          <span className={s.socketEdge} aria-hidden="true" />
          <span className={s.socketRing} aria-hidden="true">
            <span className={s.socketSpin} />
          </span>
        </span>
        {/* While a matching tile is in the air the socket says what to do
            with it. Filled or not: dropping onto a filled socket swaps the
            pick, which is the same thing clicking it already does. */}
        <span
          className={
            dropReady
              ? s.socketDropLabel
              : spin
                ? `${s.socketName} ${s.socketNameSpin}`
                : filled
                  ? s.socketName
                  : s.socketLabel
          }
          // A name that changes ten times a second is noise to a screen
          // reader; the landed pick is announced through the button's label.
          aria-hidden={spin ? true : undefined}
        >
          {dropReady ? "Drag to drop" : spin ? spin.name : filled ? filled.name : label}
        </span>
      </button>
      {lock ? <div className={s.socketLockSlot}>{lock}</div> : null}
      {filled ? (
        <button
          type="button"
          className={s.socketClear}
          onClick={onClear}
          aria-label={`Clear ${filled.name}`}
        >
          <X size={14} strokeWidth={2.2} className={s.socketClearIcon} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
