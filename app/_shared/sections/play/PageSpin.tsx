import type { ComponentProps } from "react";
import { SpinMini } from "./spin/SpinMini";
import { RecordScreen } from "./islands/RecordScreen";
import { loadSpinScope } from "./load";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import s from "./play.module.css";

type PageSpinProps = Omit<ComponentProps<typeof SpinMini>, "lock" | "scope"> & {
  /** The side the page is about: the show on a podcast page, the person on a speaker page. */
  scope: { kind: "podcast" | "speaker"; id: string };
  /** The pool, already read by the page in its own statement (`pagePlayOf`); null when that read failed. Absent: read here. */
  pool?: SpinScopeData | null;
};

/**
 * A page's own Spin (server) on the page's own card surface: the page's side held, the other side
 * spinning. Its pool is read here (content tier, keyed by the page's subject), so the machine paints
 * with it, unless the page read it in its own statement (`pool`). It stands on its own; the page's
 * Kairon (`LiveBand`) is a separate section.
 */
export async function PageSpin(input: PageSpinProps) {
  const { scope, pool: preRead, ...props } = input;
  const pool = "pool" in input ? (preRead ?? null) : await loadSpinScope(scope.kind, scope.id);
  return (
    <div className={s.slab} data-page-spin>
      <SpinMini {...props} lock={scope.kind === "podcast" ? "show" : "speaker"} scope={pool} className={`rounded-[24px] ${props.className ?? ""}`} />
      <RecordScreen />
    </div>
  );
}
