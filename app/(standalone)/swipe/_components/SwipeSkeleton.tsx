import ex from "@/app/_shared/styles/explore.module.css";
import s from "@/app/_shared/sections/play/swipe/swipe.module.css";

/** The deck until it arrives: the top bar's three controls and a ghost card where the deck lands. */
export function SwipeSkeleton() {
  return (
    <div className={`${ex.root} ${s.stage}`} aria-busy="true" aria-label="Loading the deck">
      <div className={s.app} data-skeleton="swipe-app">
        <header className={s.top}>
          <span className={s.iconBtn} aria-hidden />
          <span />
          <span className={s.iconBtn} aria-hidden />
        </header>
        <main className={s.compactStage}>
          <div className={s.mini}>
            <div className={s.miniStack}>
              <div className={s.miniGhost} aria-hidden>
                <div className={s.ghostPhoto} />
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
