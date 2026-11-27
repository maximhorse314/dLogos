import { cache, Suspense } from "react";
import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { queryOf } from "../_lib/flow";
import { flowHref, hasPair, parseFlowUrl, pickerPairQuery, stepAfterVote, type FlowUrlState } from "../_lib/state";
import s from "./nominate.module.css";
import { Art } from "./Art";
import { PayoffPulse } from "./pulses";
import { pickerPairOf } from "./VoteStep";
import { PayoffCard } from "./islands/PayoffCard";
import { PublishPickerAnswer } from "./islands/PickerAnswer";
import type { PickerPair, PickerSlots } from "./islands/PickerStage";
import type { StepRouteProps } from "./StepPage";

/*
 * THE URL'S PAIR, STREAMED WITH THE PAGE (the flow's `/nominate` only; docs/routes/nominate.md,
 * pillar 2). The picker is built at deploy with nothing picked (`BuiltPicker`). For a URL naming a
 * side (a nomination page's Vote button, a podcast page's "Nominate a guest", a reload) these
 * per-request holes draw, in their final places in the built picker, each named socket's mark
 * (its image and its name) and the made pair's voter line, from the request's one answer
 * (`pickerPairOf`, the same as `loadPickerPair`'s), and hand that answer to the picker's reads
 * (`PickerAnswer`), so `PickerStage` asks no Server Action for it and shows these slots until the
 * fan's next pick. In the static shell each is a no-space boundary (a URL naming nothing draws
 * nothing); once the URL names it, the element's own pulse, then the element.
 */

type Side = "speaker" | "show";

/** The request's query and the picker state it names. */
async function urlOf(route: StepRouteProps): Promise<{ query: string; url: FlowUrlState }> {
  const query = await queryOf(route.searchParams);
  return { query, url: parseFlowUrl(new URLSearchParams(query), "vote") };
}

const names = (url: FlowUrlState, side: Side) => Boolean(side === "speaker" ? url.guest || url.web : url.podcast);

/**
 * The page's answer for its URL, once per request (every hole and the publisher share it):
 * undefined when the URL belongs on another step (`PickerRedirect` sends it there), null when it
 * could not be read (the picker then asks for itself).
 */
const answerOf = cache(async (query: string): Promise<PickerPair | null | undefined> => {
  try {
    return (await pickerPairOf(query)) ?? undefined;
  } catch (error) {
    console.error("[nominate] the picker's pair hole failed", error);
    return null;
  }
});

/** The slots `BuiltPicker` passes through to `PickerStage`. */
export function pickerSlots(route: StepRouteProps): PickerSlots {
  return {
    speaker: { art: <SocketMark route={route} side="speaker" part="art" />, name: <SocketMark route={route} side="speaker" part="name" /> },
    show: { art: <SocketMark route={route} side="show" part="art" />, name: <SocketMark route={route} side="show" part="name" /> },
    payoff: <VoterLine route={route} />,
    vote: <VoteNow route={route} />,
  };
}

type MarkProps = { route: StepRouteProps; side: Side; part: "art" | "name" };

function SocketMark(props: MarkProps) {
  return (
    // Takes no space: the URL's mark drawn over the built socket (nothing when the URL names no one on this side).
    <Suspense>
      <SocketMarkNamed {...props} />
    </Suspense>
  );
}

async function SocketMarkNamed({ route, side, part }: MarkProps) {
  const { query, url } = await urlOf(route);
  if (!names(url, side)) return null;
  return (
    <Suspense fallback={part === "art" ? <SocketArtPulse /> : <SocketNamePulse side={side} />}>
      <SocketMarkBody query={query} side={side} part={part} />
    </Suspense>
  );
}

/** The socket's mark as `PickerStage` draws a filled socket's (`Art` at the socket's size, the name
 *  under it); `data-socket-mark` / `data-socket-name` make the built socket read as filled (CSS). */
async function SocketMarkBody({ query, side, part }: { query: string; side: Side; part: "art" | "name" }) {
  const mark = (await answerOf(query))?.marks[side];
  if (!mark) return null;
  return part === "art" ? (
    <span className={s.socketMark} data-socket-mark="">
      <Art src={mark.src} name={mark.initials} size={220} high />
    </span>
  ) : (
    <span className={s.socketName} data-socket-name="">
      {mark.name}
    </span>
  );
}

/** The mark's box pulsing, as a socket waiting for its mark draws it in the browser. */
function SocketArtPulse() {
  return (
    <span className={s.socketMark} data-socket-mark="">
      <Bone className="h-full w-full rounded-[inherit]" />
    </span>
  );
}

function SocketNamePulse({ side }: { side: Side }) {
  return (
    <span className={s.socketName} data-socket-name="">
      <TextBone text={side === "speaker" ? "A speaker's name" : "A show's name"} />
    </span>
  );
}

function VoterLine({ route }: { route: StepRouteProps }) {
  return (
    // Takes no space: the URL's voter line in its slot, reserved in every state (nothing unless the URL names a pair).
    <Suspense>
      <VoterLineNamed route={route} />
    </Suspense>
  );
}

async function VoterLineNamed({ route }: { route: StepRouteProps }) {
  const { query, url } = await urlOf(route);
  if (!hasPair(url)) return null;
  return (
    <Suspense fallback={<PayoffPulse />}>
      <VoterLineBody query={query} />
    </Suspense>
  );
}

async function VoterLineBody({ query }: { query: string }) {
  const answer = await answerOf(query);
  return answer?.payoff ? <PayoffCard payoff={answer.payoff} fans={answer.fans} /> : null;
}

function VoteNow({ route }: { route: StepRouteProps }) {
  return (
    // Takes no space: the URL's pair's Vote now in its reserved row (nothing unless the URL names a whole pair).
    <Suspense>
      <VoteNowNamed route={route} />
    </Suspense>
  );
}

/**
 * The URL's pair's Vote now, before hydration: the element and the href `PickerStage` draws for
 * that pair (`stepAfterVote`: Pledge when the server offers one, else Shape), so the stage takes it over with
 * nothing moving; `data-vote-hole` hides the built teaser's Vote now under it (CSS).
 */
async function VoteNowNamed({ route }: { route: StepRouteProps }) {
  const { query, url } = await urlOf(route);
  if (!hasPair(url)) return null;
  const answer = await answerOf(query);
  const speaker = answer?.marks.speaker;
  const show = answer?.marks.show;
  if (!answer || !speaker || !show) return null;
  return (
    <div className={`${s.teaseVoteInner} ${s.teaseVoteOn}`} data-vote-hole="">
      <SiteLink
        href={flowHref(stepAfterVote(url, answer.pledgeOffered))}
        prefetch={false}
        scroll={false}
        className={s.btnPrimary}
        aria-label={`Vote now: ${speaker.name} on ${show.name}`}
      >
        Vote now
      </SiteLink>
    </div>
  );
}

/** Beside the picker: hands the page's answer for its URL's pair to the picker's reads. */
export function PickerAnswer({ route }: { route: StepRouteProps }) {
  return (
    // Takes no space: hands the page's answer for its URL's pair to the picker (a side effect).
    <Suspense>
      <PickerAnswerBody route={route} />
    </Suspense>
  );
}

async function PickerAnswerBody({ route }: { route: StepRouteProps }) {
  const { query, url } = await urlOf(route);
  if (!names(url, "speaker") && !names(url, "show")) return null;
  const answer = await answerOf(query);
  // A URL that belongs on another step: `PickerRedirect` sends it there.
  if (answer === undefined) return null;
  return (
    <PublishPickerAnswer pairQuery={pickerPairQuery(url)} guest={url.web ? null : url.guest} podcast={url.podcast} whole={hasPair(url)} answer={answer} />
  );
}
