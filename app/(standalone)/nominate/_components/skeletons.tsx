import { Bone, skeletonId, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "./nominate.module.css";

/*
 * THE FLOW'S SKELETONS (static tier): what the top bar and the picker show until they stream (the card
 * steps' pulses live with their frames, `pulses.tsx`), at their final size (`npm run check:skeletons`).
 */

/** The top bar: wordmark, progress rail, Reset. */
export function TopBarSkeleton() {
  return (
    <header className={s.topBar} {...skeletonId("nominate-topbar")} aria-busy="true" aria-label="Loading the steps">
      <Bone className="h-6 w-24 rounded-md" />
      <Bone className="h-9 w-[min(420px,52vw)] rounded-full" />
      <Bone className="h-10 w-10 rounded-xl min-[521px]:w-24" />
    </header>
  );
}

/*
 * The picker's skeleton is drawn in the picker's own layout classes (the stage grid, the rails,
 * the altar, the socket row), so every part sits where the picker puts it at every width; only
 * the contents are bones. Bone sizes are the measured ones (`npm run check:skeletons`, 1440 and
 * 390 px).
 */
const RAIL_TABS = ["w-[73px]", "w-[86px]", "w-[74px]", "w-[103px]"];
const TILES_PER_COLUMN = 4;

/** One rail: its name, the search field, the tab row, then two columns of tiles (one on a phone). */
function RailSkeleton({ side }: { side: "speaker" | "show" }) {
  const face = side === "speaker";
  return (
    <div className={face ? s.rail : `${s.rail} ${s.railMobileHidden}`}>
      <div className={face ? s.railHead : `${s.railHead} ${s.railHeadRight}`}>
        <span className={s.railLabel}>
          <TextBone text={face ? "Speakers" : "Shows"} />
        </span>
        <Bone className="h-[47px] w-full rounded-full" />
        <div className={s.tabRow}>
          {RAIL_TABS.map((w) => (
            <Bone key={w} className={`h-[34px] rounded-full ${w}`} />
          ))}
        </div>
      </div>
      <div className={s.railBody}>
        <RailTilesSkeleton side={side} />
      </div>
    </div>
  );
}

/** A rail's tile columns: in the picker's skeleton, and the rail body's pulse while the picker reads another list (`PickerStage`). */
export function RailTilesSkeleton({ side }: { side: "speaker" | "show" }) {
  return (
    <div className={s.railCols} aria-busy="true" aria-label={side === "speaker" ? "Loading speakers" : "Loading shows"}>
      {[0, 1].map((col) => (
        <div key={col} className={s.railCol}>
          <div className={s.railHalf}>
            {Array.from({ length: TILES_PER_COLUMN }).map((_, i) => (
              <div key={i} className={s.tile}>
                <Bone className={`aspect-square w-full ${side === "speaker" ? "rounded-full" : "rounded-2xl"}`} />
                <span className={s.tileName}>
                  <TextBone text="Speaker name" />
                </span>
                <span className={s.tileMeta}>
                  <TextBone text="00 nominations" />
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The picker: two rails flanking the altar (title, the two sockets, Vote now, Shuffle); on a phone, the altar, the side switch and one rail. */
export function PickerSkeleton() {
  return (
    <div className={s.stage} {...skeletonId("nominate-step")} aria-busy="true" aria-label="Loading the picker">
      <div className={s.sideTabs}>
        <Bone className="h-[52px] flex-1 rounded-[14px]" />
        <Bone className="h-[52px] flex-1 rounded-[14px]" />
      </div>
      <RailSkeleton side="speaker" />
      <div className={s.altar}>
        <p className={s.altarTitle}>
          <TextBone text="Make timely" />
          <br />
          <TextBone text="episodes happen." />
        </p>
        <p className={s.altarSub}>
          <TextBone text="Pick a speaker, then pick the show." />
        </p>
        <div className={s.socketRow}>
          <div className={`${s.socket} ${s.socketFace}`}>
            <Bone className="h-[var(--socket-h)] w-full rounded-full" />
            <span className={s.socketLabel}>
              <TextBone text="Pick a speaker" />
            </span>
            <div className={s.socketLockSlot} />
          </div>
          <div className={s.arrowSlot} />
          <div className={`${s.socket} ${s.socketShow}`}>
            <Bone className="h-[var(--socket-h)] w-full rounded-[22px]" />
            <span className={s.socketLabel}>
              <TextBone text="Pick a show" />
            </span>
            <div className={s.socketLockSlot} />
          </div>
        </div>
        <div className={s.payoffSlot} />
        <div className={s.pairActions}>
          <div className={s.teaseVote}>
            <Bone className="h-11 w-[94px] rounded-xl" />
          </div>
          <Bone className="h-[33px] w-[92px] rounded-full" />
        </div>
      </div>
      <RailSkeleton side="show" />
    </div>
  );
}
