import { Lock, LockOpen, Shuffle } from "lucide-react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import type { Side } from "./logic";

interface ShuffleControlsProps {
  onShuffle: () => void;
  /** False when no unlocked side has anything new to land on. */
  canShuffle: boolean;
  running: boolean;
}

/**
 * Shuffle, alone under Vote now. It is a light outlined pill rather than a
 * second filled button, so Vote now reads as the one thing to do and Shuffle
 * as the way to see another pair. Each side's Lock lives under its name in
 * the socket (SocketLock), the same way Spin gives each reel its own Lock.
 */
export function ShuffleControls({ onShuffle, canShuffle, running }: ShuffleControlsProps) {
  return (
    <button
      type="button"
      className={s.shuffleBtn}
      onClick={onShuffle}
      disabled={!canShuffle}
      aria-busy={running || undefined}
    >
      <Shuffle size={15} strokeWidth={2.2} aria-hidden="true" className={running ? s.shuffleIconSpin : undefined} />
      Shuffle
    </button>
  );
}

/**
 * One side's Lock, a quiet icon right under the socket's name. It holds the
 * speaker (or the show) through the next Shuffle. Hidden until the socket has
 * someone to hold, but it keeps its space so the marks never move; locked, it
 * takes its side's colour, gold for a person and violet for a show, the same
 * grammar as the rings.
 */
export function SocketLock({
  side,
  name,
  on,
  running,
  onToggle,
}: {
  side: Side;
  name: string | null;
  on: boolean;
  running: boolean;
  onToggle: (side: Side) => void;
}) {
  const shown = name !== null;
  const classes = [s.lockBtn, side === "speaker" ? s.lockSpeaker : s.lockShow];
  if (shown) classes.push(s.lockShown);
  if (on) classes.push(s.lockOn);
  const label = name ? (on ? `Unlock ${name}` : `Keep ${name} for the next shuffle`) : undefined;
  return (
    <button
      type="button"
      className={classes.join(" ")}
      data-lock={side}
      aria-pressed={on}
      // Hidden, it is out of the tab order and the accessibility tree; it
      // still holds its space so the marks never move.
      aria-hidden={shown ? undefined : true}
      tabIndex={shown ? undefined : -1}
      // A side that is mid-spin has nothing settled to hold yet.
      disabled={!shown || running}
      aria-label={label}
      title={label}
      onClick={() => onToggle(side)}
    >
      {on ? (
        <Lock size={14} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <LockOpen size={14} strokeWidth={2.2} aria-hidden="true" />
      )}
    </button>
  );
}
