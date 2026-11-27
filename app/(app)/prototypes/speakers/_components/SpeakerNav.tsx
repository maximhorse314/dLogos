import { cn } from "@/utils/utils";
import { SECTIONS } from "../_lib/sections";
import s from "./endgame.module.css";

/** The sticky section nav: plain anchors under the shell's top bar (--shell-top). */
export function SpeakerNav() {
  return (
    <nav className={s.nav} aria-label="Sections">
      <div className={cn(s.container, s.navInner)}>
        {SECTIONS.map(({ id, nav }) => (
          <a key={id} href={`#${id}`} className={s.navLink}>
            {nav}
          </a>
        ))}
      </div>
    </nav>
  );
}
