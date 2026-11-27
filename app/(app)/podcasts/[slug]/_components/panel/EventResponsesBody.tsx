import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { PanelFormResponse } from "@/services/podcasts/types";
import type { PodcastEvent } from "@/constants/podcastEvents";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { cn } from "@/utils/utils";
import { EVENT_FIT_ROOT, EVENT_RESPONSES_FIT_ID } from "./eventFit";
import { INVOLVEMENT_LABEL, RESPONSE_TIME, responsesBodyFitVars } from "./responsesFit";
import { AutoRefresh } from "./AutoRefresh";
import { DownloadCsvButton } from "./DownloadCsvButton";
import { ResponsesSignIn } from "./ResponsesSignIn";

export interface EventResponsesProps {
  event: PodcastEvent;
  slug: string;
  podcast: { id: string; name: string };
  view: "all" | "questions";
  viewerEmail: string | null;
  /** What the viewer hole found (`responsesHoles.tsx`): the rows, a viewer without access (or none), or a failed read. */
  state: { kind: "ok"; rows: PanelFormResponse[] } | { kind: "denied" } | { kind: "error"; message: string };
}

/** The responses, for the viewer the page's viewer hole read (`responsesHoles.tsx`), or the sign-in box signed out. */
export function EventResponsesBody(props: EventResponsesProps) {
  const { event, podcast, view, viewerEmail, state } = props;
  const shape =
    state.kind === "ok"
      ? ({ kind: "ok", rows: state.rows, view } as const)
      : state.kind === "denied"
        ? ({ kind: "denied", showName: event.showName, podcastName: podcast.name, viewerEmail } as const)
        : state;
  return (
    <>
      {/* The list skeleton's size for this answer (`responsesFit.ts`), in the same chunk as the body. */}
      <SkeletonFitStyle root={EVENT_FIT_ROOT} id={EVENT_RESPONSES_FIT_ID} vars={responsesBodyFitVars(shape)} />
      <Body {...props} />
    </>
  );
}

function Body({ event, slug, podcast, view, viewerEmail, state }: EventResponsesProps) {
  const base = `/podcasts/${slug}/${event.path}/responses`;

  if (state.kind === "denied") {
    return (
      <div className="rounded-2xl border border-dld-rule/15 p-6">
        <p className="font-author text-[20px] font-medium">This page is for the {event.showName} team</p>
        <p className="mt-2 text-[15px] text-dld-textSoft">
          {viewerEmail
            ? `${viewerEmail} doesn't have access to this show. Ask the dLogos team to add your email as a manager of ${podcast.name}.`
            : "Sign in with the email the dLogos team added for your show."}
        </p>
        {!viewerEmail && <ResponsesSignIn showName={event.showName} />}
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <>
        <AutoRefresh everyMs={10_000} />
        <p className="text-[15px] text-red-600 dark:text-red-400" role="alert">{state.message}</p>
      </>
    );
  }

  const all = state.rows;
  const questions = all.filter((r) => r.question);
  const sponsors = all.filter((r) => r.involvement.includes("sponsor")).length;
  const guests = all.filter((r) => r.involvement.includes("guest")).length;

  return (
    <>
      <AutoRefresh everyMs={10_000} />
      <p className="text-[14px] text-dld-textMute">
        {all.length} {all.length === 1 ? "response" : "responses"} · {questions.length} {questions.length === 1 ? "question" : "questions"} ·{" "}
        {sponsors} want to sponsor · {guests} want to be a guest · refreshes every 10 seconds
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <nav className="flex gap-2" aria-label="Show">
          <Tab href={base} on={view === "questions"}>Questions ({questions.length})</Tab>
          <Tab href={`${base}?view=all`} on={view === "all"}>Everyone ({all.length})</Tab>
        </nav>
        {view === "all" && all.length > 0 && (
          <DownloadCsvButton slug={slug} path={event.path} />
        )}
      </div>

      <ul className="mt-5 flex flex-col gap-3">
        {(view === "questions" ? questions : all).map((r) => (
          <ResponseCard key={r.id} r={r} showContact={view === "all"} />
        ))}
      </ul>
      {(view === "questions" ? questions : all).length === 0 && (
        <p className="mt-6 text-[15px] text-dld-textMute">
          {view === "questions" ? "No questions yet. New ones appear here on their own." : "No responses yet."}
        </p>
      )}
    </>
  );
}

function Tab({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <SiteLink
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn(
        "rounded-full border px-4 py-1.5 text-[14px]",
        on ? "border-dld-violet bg-dld-violet text-white" : "border-dld-rule/20 text-dld-text hover:border-dld-violet/50",
      )}
    >
      {children}
    </SiteLink>
  );
}

function ResponseCard({ r, showContact }: { r: PanelFormResponse; showContact: boolean }) {
  return (
    <li className="rounded-2xl border border-dld-rule/15 bg-dld-surface p-4 sm:p-5" data-testid="panel-response">
      {r.question && (
        <>
          <p className="text-[18px] font-medium leading-snug sm:text-[20px]">{r.question}</p>
          {r.questionFor && <p className="mt-1 text-[14px] text-dld-goldInk">For {r.questionFor}</p>}
        </>
      )}
      <div className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[14px] text-dld-textSoft", r.question && "mt-3")}>
        <span className="font-medium text-dld-text">{r.name}</span>
        {r.occupation && <span>· {r.occupation}</span>}
        {showContact && (
          <a href={`mailto:${r.email}`} className="underline underline-offset-2">
            {r.email}
          </a>
        )}
        <span className="text-dld-textMute">· {RESPONSE_TIME.format(new Date(r.createdAt))}</span>
      </div>
      {showContact && r.involvement.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.involvement.map((id) => (
            <span key={id} className="rounded-full bg-dld-btn2 px-2.5 py-0.5 text-[13px] text-dld-ink">
              {INVOLVEMENT_LABEL.get(id) ?? id}
            </span>
          ))}
        </div>
      )}
      {showContact && r.context && <p className="mt-2 whitespace-pre-line text-[15px] text-dld-text">{r.context}</p>}
    </li>
  );
}
