import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { NO_PLEDGES, NO_SELECTION, PledgesFrame, PledgesNotice, SIGNED_OUT_LIST } from "./PledgesFrame";

/**
 * The dashboard's skeletons, fitted to the fan by the page's viewer hole (`_lib/skeletonFit.ts`:
 * CSS variables on `[data-pledges-page]`, phone values below `sm`, wide ones from `sm` up). Without
 * a fit they draw one plain pledge.
 */

/** Before first paint the layout hint (`html[data-auth]`) picks one: bones signed in, the signed-out notice signed out. */
const IN_ONLY = "hidden [html[data-auth=in]_&]:block";
const OUT_ONLY = "block [html[data-auth=in]_&]:hidden";

/** Per card slot: its notes' height (`--n`, from `--sk-l<k>m` / `--sk-l<k>d`) and whether it shows. */
const SLOTS = [
  "[--n:var(--sk-l1m,0)] sm:[--n:var(--sk-l1d,0)]",
  "[--n:var(--sk-l2m,0)] sm:[--n:var(--sk-l2d,0)] [display:var(--sk-l2,none)]",
  "[--n:var(--sk-l3m,0)] sm:[--n:var(--sk-l3d,0)] [display:var(--sk-l3,none)]",
] as const;

/** One pledge card: the pair, the beneficiary, the amount line, its notes (the fit's height), the "Pledge more" footer. */
function PledgeCardSkeleton({ slot }: { slot: string }) {
  return (
    <div className={`rounded-xl border border-gray-200/70 p-4 dark:border-white/10 ${slot}`}>
      <div className="flex h-9 items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bone className="h-9 w-9 rounded-full" />
          <Bone className="h-7 w-7 rounded-lg" />
          <div className="space-y-1.5">
            <Bone className="h-4 w-32 rounded-full" />
            <Bone className="h-3 w-24 rounded-full" />
          </div>
        </div>
        <Bone className="h-5 w-20 rounded-full" />
      </div>
      <div className="mt-3 flex h-8 items-center gap-2">
        <Bone className="h-8 w-8 rounded-full" />
        <Bone className="h-3 w-48 max-w-full rounded-full" />
      </div>
      <Bone className="mt-3 h-7 w-56 max-w-full rounded-full" />
      <Bone className="w-full rounded-lg" style={{ marginTop: "min(4px, calc(var(--n) * 4px))", height: "max(0px, calc(var(--n) * 1px - 4px))" }} />
      <div className="mt-3 flex justify-end border-t border-gray-200/70 pt-3 dark:border-white/10">
        <Bone className="h-4 w-24 rounded-full" />
      </div>
    </div>
  );
}

/** Cards past the drawn slots: one block of card-height bones, as tall as the fit says. */
const REST =
  "animate-pulse rounded-xl [display:var(--sk-lr,none)] h-[calc(var(--sk-lrm,0)*1px)] sm:h-[calc(var(--sk-lrd,0)*1px)] " +
  "bg-[repeating-linear-gradient(to_bottom,rgba(52,34,73,0.07)_0_195px,transparent_195px_211px)] " +
  "dark:bg-[repeating-linear-gradient(to_bottom,rgba(255,255,255,0.06)_0_195px,transparent_195px_211px)]";

/** The list: the fan's cards (the fit shows up to three slots and the rest block), or their empty notice. */
export function PledgeListSkeleton() {
  return (
    <>
      <div className="space-y-4 [display:var(--sk-pk,block)]" aria-busy="true" aria-label="Loading your pledges" data-skeleton="pledges-list">
        {SLOTS.map((slot) => (
          <PledgeCardSkeleton key={slot} slot={slot} />
        ))}
        <div className={REST} />
      </div>
      <div className="[display:var(--sk-pe,none)]">
        <PledgesNotice>{NO_PLEDGES}</PledgesNotice>
      </div>
    </>
  );
}

/**
 * The detail card: the pair, the beneficiary, the amounts box, the two actions, the offer's
 * sentence, the receipt links, the release box, the renewal panel, the timeline. The variable parts'
 * heights come from the fit (`--sk-d<part>m` / `d`); the defaults are `DETAIL_DEFAULTS`.
 */
export function PledgeDetailSkeleton() {
  return (
    <>
      <div
        className={
          "[display:var(--sk-pk,block)] " +
          "[--da:var(--sk-dam,242)] sm:[--da:var(--sk-dad,242)] [--dx:var(--sk-dxm,0)] sm:[--dx:var(--sk-dxd,0)] " +
          "[--dr:var(--sk-drm,94)] sm:[--dr:var(--sk-drd,94)] [--dp:var(--sk-dpm,0)] sm:[--dp:var(--sk-dpd,0)] " +
          "[--dt:var(--sk-dtm,66)] sm:[--dt:var(--sk-dtd,66)]"
        }
        aria-busy="true"
        aria-label="Loading the pledge"
        data-skeleton="pledges-detail"
      >
        <div className="flex h-[43px] items-center gap-3">
          <Bone className="h-10 w-10 rounded-full" />
          <Bone className="h-9 w-9 rounded-lg" />
          <div className="space-y-1.5">
            <Bone className="h-4 w-36 rounded-full" />
            <Bone className="h-3 w-28 rounded-full" />
          </div>
        </div>
        <div className="mt-5 flex h-9 items-center gap-3">
          <Bone className="h-8 w-8 rounded-full" />
          <Bone className="h-4 w-48 max-w-full rounded-full" />
        </div>
        <Bone className="mt-5 w-full rounded-xl" style={{ height: "calc(var(--da) * 1px)" }} />
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Bone className="h-8 rounded-md" />
          <Bone className="h-8 rounded-md" />
        </div>
        <Bone className="w-full rounded-md" style={{ marginTop: "min(20px, calc(var(--dx) * 20px))", height: "calc(var(--dx) * 1px)" }} />
        <Bone className="mt-5 h-4 w-40 rounded-full" />
        <Bone className="mt-5 w-full rounded-xl" style={{ height: "calc(var(--dr) * 1px)" }} />
        <Bone className="w-full rounded-2xl" style={{ marginTop: "min(20px, calc(var(--dp) * 20px))", height: "calc(var(--dp) * 1px)" }} />
        <Bone className="mt-5 h-5 w-24 rounded-full" />
        <Bone className="mt-3 w-full rounded-xl" style={{ height: "calc(var(--dt) * 1px)" }} />
      </div>
      <div className="[display:var(--sk-pe,none)]">
        <PledgesNotice>{NO_SELECTION}</PledgesNotice>
      </div>
    </>
  );
}

/** The list card while the fan is not known yet: its skeleton signed in, the signed-out notice signed out (the hint decides). */
export function PledgeListPending() {
  return (
    <>
      <div className={IN_ONLY}>
        <PledgeListSkeleton />
      </div>
      <div className={OUT_ONLY}>
        <PledgesNotice testId="pledge-list-empty">{SIGNED_OUT_LIST}</PledgesNotice>
      </div>
    </>
  );
}

/** The detail card while the fan is not known yet, the same way. */
export function PledgeDetailPending() {
  return (
    <>
      <div className={IN_ONLY}>
        <PledgeDetailSkeleton />
      </div>
      <div className={OUT_ONLY}>
        <PledgesNotice>{NO_SELECTION}</PledgesNotice>
      </div>
    </>
  );
}

/** The page until the dashboard hydrates: the frame and each card's pending state. */
export function PledgesDashboardSkeleton() {
  return <PledgesFrame list={<PledgeListPending />} detail={<PledgeDetailPending />} />;
}
