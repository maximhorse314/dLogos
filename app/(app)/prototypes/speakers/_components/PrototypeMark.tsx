import s from "./endgame.module.css";

/** Ankit's ruling (2026-10-06): one very subtle mark covers the mock dLogos layer on these pages. */
export function PrototypeMark() {
  return (
    <span className={s.prototypeMark} data-prototype-mark>
      Prototype
    </span>
  );
}
