import { ArrowLeft } from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import { Bone, TextBone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { PILL_BUTTON_CLASS } from "@/app/_shared/primitives/SectionShell";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { FavoritesPromptSkeleton } from "@/app/_shared/onboarding/FavoritesPromptSkeleton";
import { cn } from "@/utils/utils";
import { FAN_ACTIVITY_ROWS, FAN_QUADRANT_ROWS, FAN_QUADRANTS, VIEWER_GATED } from "../../_lib/skeletonFit";
import s from "../fanProfile.module.css";
import { BoxBone, LinesBone } from "../skeletonBones";
import { OWNER_EMPTY } from "./FanFavorites";
import { FanStats } from "./FanView";

/**
 * THE FAN VIEW'S SKELETONS — hidden unless the skeleton fit says the profile is a fan
 * (`--sk-v-fan: block`, `_lib/skeletonFit.ts`). Built from the fan view's own classes (`/explore`'s
 * stylesheet and `fanProfile.module.css`) with invisible text or bones in place of the words, so
 * each part has its region's size; the fit sets the lines that vary (name, bio) and the list
 * lengths (each favourites quadrant's rows or its empty line, the activity rows, Show more).
 * The owner's parts (their buttons' rows, the favorites prompt, Add, the watchlist switch, their
 * empty lines, sign-out) come from the page's viewer fit, the `fit` hole; while the hint says signed
 * in, the parts it may resize stay invisible until it lands (`VIEWER_GATED`). Not fitted: the
 * owner's pledges strip, read in the browser (docs/routes/profile.md, Tech debt).
 */

const FAN_ONLY = { display: "var(--sk-v-fan,none)", minHeight: "auto" } as const;

export function FanNavSkeleton() {
  return (
    <div className={e.root} style={FAN_ONLY} aria-hidden="true">
      <div className={`${e.container} ${s.backRow}`} {...skeletonId("fan-nav")}>
        <span className={s.back}>
          <ArrowLeft className="h-4 w-4 opacity-0" aria-hidden="true" />
          <TextBone text="Back" />
        </span>
      </div>
    </div>
  );
}

export function FanHeroSkeleton() {
  return (
    <div className={e.root} style={FAN_ONLY} aria-hidden="true">
      <div className={cn(e.hero, s.hero)} {...skeletonId("hero")}>
        <div className={`${e.container} ${e.heroInner}`}>
          <div className={s.identity}>
            <Bone className={cn(s.avatar, "rounded-2xl")} />
            <div className={cn(e.heroTitle, "w-full")}>
              <LinesBone v="--sk-fnm" bar="mx-auto w-1/2" className="md:[--sk-fnm:var(--sk-fnd,1)]" />
            </div>
            <div className={cn(s.bio, "w-[54ch] max-w-full")} style={{ display: "var(--sk-fb,none)" }}>
              <LinesBone v="--sk-fbm" bar="mx-auto w-full" className="md:[--sk-fbm:var(--sk-fbd,1)]" />
            </div>
            <div className={s.socials} style={{ display: "var(--sk-fso,none)" }}>
              <Bone className={cn(s.social, "rounded-full")} />
            </div>
            <div className={cn(s.actions, VIEWER_GATED)}>
              <BoxBone className={e.btn} text="Vote now" radius="rounded-[12px]" />
              <span className={cn(e.btn, "relative")}>
                <Bone className="absolute inset-0 rounded-[12px]" />
                <span className="invisible h-4 w-4" />
                <span className="invisible">Share</span>
              </span>
            </div>
          </div>
          <div className={cn("contents", VIEWER_GATED)}>
            <FanStats />
          </div>
        </div>
      </div>
    </div>
  );
}

/** A favourites row: art, name and subline. */
function FavoriteRowBone() {
  return (
    <div className={s.row}>
      <Bone className={s.rowArt} />
      <div className={s.rowBody}>
        <span className={s.rowName}>
          <TextBone text="A favourite name" />
        </span>
        <p className={s.rowSub}>
          <TextBone text="Podcast" />
        </p>
      </div>
    </div>
  );
}

/** Rows `n`..3 of a quadrant; the first one the fit hides (`--sk-f<q><n>: none`) hides the rest. */
function QuadrantRows({ q, n }: { q: string; n: number }) {
  return (
    <div style={{ display: n === 1 ? "contents" : `var(--sk-f${q}${n},contents)` }}>
      <FavoriteRowBone />
      {n < FAN_QUADRANT_ROWS && <QuadrantRows q={q} n={n + 1} />}
    </div>
  );
}

/** An activity row: its mark, one line and the date; the first carries the guessed extra lines on a phone. */
function ActivityRowBone({ first }: { first: boolean }) {
  return (
    <div className={`${s.row} ${s.rowTight}`}>
      <Bone className="h-10 w-10 shrink-0 rounded-full" />
      <div className={s.rowBody}>
        <p className={s.rowLine}>
          <TextBone text="Favorited podcast The Show" />
          {first && <span className="block md:hidden" style={{ height: "calc(var(--sk-fax,0) * 1lh)" }} />}
        </p>
        <p className={s.rowWhen}>
          <TextBone text="Aug 20" />
        </p>
      </div>
    </div>
  );
}

/** Activity rows `n`..10; the first one the fit hides (`--sk-fa<n>: none`) hides the rest. */
function ActivityRows({ n }: { n: number }) {
  return (
    <div style={{ display: n === 1 ? "contents" : `var(--sk-fa${n},contents)` }}>
      <ActivityRowBone first={n === 1} />
      {n < FAN_ACTIVITY_ROWS && <ActivityRows n={n + 1} />}
    </div>
  );
}

/** An owner's control in a quadrant's head: Add, or the episodes' Favourites / Watchlist switch. */
function OwnerQuadTools({ q }: { q: (typeof FAN_QUADRANTS)[number] }) {
  if (q === "n") return null;
  return (
    <div className={s.quadTools} style={{ display: "var(--sk-ow,none)" }}>
      {q === "e" ? (
        <span className={s.miniSeg}>
          <span className={s.miniSegBtn}>
            <TextBone text="Favourites" />
          </span>
          <span className={s.miniSegBtn}>
            <TextBone text="Watchlist" />
          </span>
        </span>
      ) : (
        <span className={s.quadLink}>
          <span className="h-3.5 w-3.5" />
          <TextBone text="Add" />
        </span>
      )}
    </div>
  );
}

/** Below the fan hero: the favourites quadrants, then the activity list; the owner's prompt and sign-out. */
export function FanBodySkeleton() {
  return (
    <div className={cn(e.root, "grow", VIEWER_GATED)} style={FAN_ONLY} aria-hidden="true" {...skeletonId("fan-body")}>
      <div style={{ display: "var(--sk-op,none)" }}>
        <FavoritesPromptSkeleton />
      </div>
      <div className={e.container}>
        <div className={e.section}>
          <div className={e.sectionHeadRow}>
            <div className={e.sectionTitle}>
              <TextBone text="Someone's favourites" />
            </div>
          </div>
          <div className={s.quadGrid}>
            {FAN_QUADRANTS.map((q) => (
              <div key={q}>
                <div className={s.quadHead}>
                  <div className={s.quadTitle}>
                    <Bone className="h-4 w-4 rounded" />
                    <TextBone text="Podcasts" />
                  </div>
                  <OwnerQuadTools q={q} />
                </div>
                <div className={s.rows} style={{ display: `var(--sk-f${q},flex)` }}>
                  <QuadrantRows q={q} n={1} />
                </div>
                <p className={s.quadEmpty} style={{ display: `var(--sk-f${q}e,none)` }}>
                  <span style={{ display: "var(--sk-ov,inline)" }}>
                    <TextBone text="Nothing here yet." />
                  </span>
                  <span style={{ display: "var(--sk-ow,none)" }}>
                    <TextBone text={OWNER_EMPTY[q]} />
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className={e.section}>
          <div className={e.sectionHeadRow}>
            <div className={e.sectionTitle}>
              <TextBone text="Recent activity" />
            </div>
            <div className={e.sortSeg}>
              <span className={e.sortSegBtn}>
                <TextBone text="Activity" />
              </span>
              <span className={e.sortSegBtn}>
                <TextBone text="Comments" />
              </span>
            </div>
          </div>
          <div className={s.rows}>
            <div style={{ display: "var(--sk-fa,contents)" }}>
              <ActivityRows n={1} />
            </div>
            <div className={e.empty} style={{ display: "var(--sk-fae,none)" }}>
              {/* The owner's empty line (`--sk-ofael`, the viewer fit) over a visitor's. */}
              <LinesBone v="--sk-ofael" d="var(--sk-fael,1)" bar="mx-auto w-2/3" className="md:[--sk-fael:1] md:[--sk-ofael:1]" />
            </div>
            <div className={e.showMoreRow} style={{ display: "var(--sk-fam,flex)" }}>
              <BoxBone className={PILL_BUTTON_CLASS} text="Show more" radius="rounded-full" />
            </div>
          </div>
        </div>

        <div className={e.section} style={{ display: "var(--sk-owb,none)" }}>
          <div className={s.signOutRow}>
            <span className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "relative")}>
              <Bone className="absolute inset-0 rounded-md" />
              <span className="invisible mr-2 h-4 w-4" />
              <span className="invisible">Sign out</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
