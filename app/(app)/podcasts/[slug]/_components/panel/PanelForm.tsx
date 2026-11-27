"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { PANEL_INVOLVEMENT, type PanelInvolvementId, type PodcastEvent } from "@/constants/podcastEvents";
import { cn } from "@/utils/utils";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { getAuthLevel } from "@/utils/userStorage";
import { useAuthState } from "@/hooks/useAuthState";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import dynamic from "next/dynamic";

// The steps after submit load on demand: only the form is the page's main control (page.md §7).
const PanelCodeStep = dynamic(() => import("./PanelAfterSubmit").then((m) => m.PanelCodeStep));
const PanelThanks = dynamic(() => import("./PanelAfterSubmit").then((m) => m.PanelThanks));
import { submitPanelForm } from "../../_lib/actions";

/**
 * A podcast event's question form (`constants/podcastEvents.ts`): a question for
 * the people on stage, who's asking, and how they'd like to work with the show.
 * ONE component for both mounts, the event's own page and the modal behind the
 * podcast page's banner, so the two can't drift; `source` records which one sent
 * it, and `event` supplies every word that differs between events.
 *
 * Submit saves the response first, so the panel gets the question whatever
 * happens next. Then, unless they are already signed in, it sends the dLogos
 * sign-in code to the email they gave (the same `useOtpVerification` the
 * sign-in dialog uses, with their name for a new account), and the thank-you
 * offers the site's favorites picker and the show's nominations.
 *
 * Name, email and occupation are remembered on the device, for every event, so
 * a second question from the same person is one field, not four.
 *
 * `preview` opens straight on a later screen without saving or sending anything
 * (`/live?preview=code` or `?preview=thanks`), to look at them; on the event's page
 * `PanelFormOnPage` reads it from the address in the browser.
 */

export type PanelPreview = "code" | "thanks";

// The first event's key, kept so people who filled that form stay remembered.
const REMEMBER_KEY = "dlogos:panel-form:sf-tech-week-2026-live";

type Remembered = { name?: string; email?: string; occupation?: string };

// Read once per stored value, so the snapshot is stable between renders. The
// server snapshot is null: the fields render blank, then fill after hydration.
const noopSubscribe = () => () => {};
let rememberedRaw: string | null | undefined;
let rememberedValue: Remembered | null = null;
function readRemembered(): Remembered | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(REMEMBER_KEY);
  } catch {
    return null;
  }
  if (raw !== rememberedRaw) {
    rememberedRaw = raw;
    try {
      const parsed: unknown = JSON.parse(raw ?? "null");
      rememberedValue = parsed && typeof parsed === "object" ? (parsed as Remembered) : null;
    } catch {
      rememberedValue = null;
    }
  }
  return rememberedValue;
}

const FIELD =
  "w-full rounded-xl border border-dld-rule/20 bg-dld-surface px-3.5 py-2.5 text-[15px] text-dld-text placeholder:text-dld-textMute focus:border-dld-violet focus:outline-none focus:ring-2 focus:ring-dld-violet/25";
const LABEL = "mb-1.5 block text-[14px] font-medium text-dld-text";
const CHIP =
  "rounded-full border px-3.5 py-1.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40";
const CHIP_ON = "border-dld-violet bg-dld-violet text-white";
const CHIP_OFF = "border-dld-rule/20 bg-dld-surface text-dld-text hover:border-dld-violet/50";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "code"; message: string }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string };

const initialStatus = (saved: string, preview?: PanelPreview): Status =>
  preview === "code" ? { kind: "code", message: saved } : preview === "thanks" ? { kind: "done", message: saved } : { kind: "idle" };

export function PanelForm({
  event,
  podcastSlug,
  podcastArt,
  source,
  preview,
  onLeave,
}: {
  event: PodcastEvent;
  /** The show's address: the submit finds the show by it. */
  podcastSlug: string;
  /** The show's artwork, already through the image proxy (the podcast loader's `image_url`). */
  podcastArt?: string | null;
  source: "page" | "widget";
  preview?: PanelPreview;
  /** Runs when a link on the thank-you leaves the form (the modal closes on it). */
  onLeave?: () => void;
}) {
  const id = useId();
  const { userInfo } = useAuthState();
  const signedIn = !!preview || getAuthLevel(userInfo) === "deep";
  const remembered = useSyncExternalStore(noopSubscribe, readRemembered, () => null);
  // null = untouched, so the remembered value shows; typing takes over.
  const [nameEdit, setName] = useState<string | null>(null);
  const [emailEdit, setEmail] = useState<string | null>(null);
  const [occupationEdit, setOccupation] = useState<string | null>(null);
  const name = nameEdit ?? remembered?.name ?? "";
  const email = emailEdit ?? remembered?.email ?? "";
  const occupation = occupationEdit ?? remembered?.occupation ?? "";
  const [question, setQuestion] = useState("");
  const [questionFor, setQuestionFor] = useState<string>(event.questionTargets[0].value);
  const [involvement, setInvolvement] = useState<PanelInvolvementId[]>([]);
  const [context, setContext] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>(() => initialStatus(event.questionSaved, preview));

  const [firstName, ...rest] = name.trim().split(/\s+/);
  const otp = useOtpVerification({
    email: preview ? "you@example.com" : email.trim(),
    userMetadata: { first_name: firstName || undefined, last_name: rest.join(" ") || undefined },
    onSuccess: () => setStatus((prev) => ({ kind: "done", message: prev.kind === "code" ? prev.message : event.questionSaved })),
  });

  const toggleInvolvement = (choice: PanelInvolvementId) =>
    setInvolvement((prev) => (prev.includes(choice) ? prev.filter((c) => c !== choice) : [...prev, choice]));

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (status.kind === "sending") return;
    setStatus({ kind: "sending" });
    const asked = question.trim().length > 0;
    try {
      const result = await submitPanelForm(podcastSlug, {
        formKey: event.formKey,
        name,
        email,
        occupation,
        involvement,
        context,
        question,
        questionFor: asked ? questionFor : null,
        source,
        website,
      });
      if (!result.success) {
        setStatus({ kind: "error", message: result.message || "We couldn't send that. Please try again." });
        return;
      }
      try {
        window.localStorage.setItem(REMEMBER_KEY, JSON.stringify({ name, email, occupation }));
      } catch {
        // Not remembered; the next question asks again.
      }
      const message = result.message || event.questionSaved;
      if (signedIn) {
        setStatus({ kind: "done", message });
        return;
      }
      setStatus({ kind: "code", message });
      void otp.requestOtp();
    } catch {
      setStatus({ kind: "error", message: "We couldn't send that. Check your connection and try again." });
    }
  }

  function askAnother() {
    setQuestion("");
    setQuestionFor(event.questionTargets[0].value);
    otp.resetOtpState();
    setStatus({ kind: "idle" });
  }

  if (status.kind === "code") {
    return (
      <PanelCodeStep
        email={preview ? "you@example.com" : email.trim()}
        busy={otp.isLoading}
        error={otp.error}
        onCode={(code) => {
          if (preview) return setStatus({ kind: "done", message: status.message });
          void otp.verifyOtp(code);
        }}
        onResend={() => {
          if (!preview) void otp.requestOtp();
        }}
        onSkip={() => setStatus({ kind: "done", message: status.message })}
      />
    );
  }

  if (status.kind === "done") {
    return (
      <PanelThanks message={status.message} signedIn={signedIn} podcastSlug={podcastSlug} showName={event.showName} onAskAnother={askAnother} onLeave={onLeave} />
    );
  }

  const sending = status.kind === "sending";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" data-testid="panel-form">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-author text-[19px] font-medium text-dld-text">{event.askHeading}</legend>
        <textarea
          id={`${id}-question`}
          aria-label="Your question"
          className={cn(FIELD, "min-h-[96px] resize-y")}
          placeholder={event.askPlaceholder}
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={sending}
        />
        <div>
          <p className="mb-2 text-[14px] text-dld-textMute" id={`${id}-for`}>Who is it for?</p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-for`}>
            {event.questionTargets.map((target) => (
              <button
                key={target.value}
                type="button"
                aria-pressed={questionFor === target.value}
                className={cn(CHIP, questionFor === target.value ? CHIP_ON : CHIP_OFF)}
                onClick={() => setQuestionFor(target.value)}
                disabled={sending}
              >
                {target.chip ?? target.value}
              </button>
            ))}
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-author text-[19px] font-medium text-dld-text">About you</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-name`} className={LABEL}>Name</label>
            <input id={`${id}-name`} className={FIELD} autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} disabled={sending} />
          </div>
          <div>
            <label htmlFor={`${id}-email`} className={LABEL}>Email</label>
            <input id={`${id}-email`} type="email" inputMode="email" className={FIELD} autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} disabled={sending} />
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-occupation`} className={LABEL}>What do you do?</label>
          <input
            id={`${id}-occupation`}
            className={FIELD}
            autoComplete="organization-title"
            placeholder="Founder at …, researcher, investor"
            maxLength={160}
            value={occupation}
            onChange={(e) => setOccupation(e.target.value)}
            disabled={sending}
          />
        </div>
        {/* Honeypot: off-screen and out of the tab order, so only a bot fills it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor={`${id}-website`}>Website</label>
          <input id={`${id}-website`} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1 flex items-center gap-3 font-author text-[19px] font-medium text-dld-text">
          <ShowArtwork name={event.showName} src={podcastArt} alt="" width={40} frameClassName="h-[50px] w-[50px]" />
          Work with {event.showName}
        </legend>
        <p className="mb-3 text-[14px] text-dld-textMute">Now or any time in the future. Pick any that fit.</p>
        <div className="flex flex-wrap gap-2">
          {PANEL_INVOLVEMENT.map((option) => {
            const on = involvement.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={on}
                className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}
                onClick={() => toggleInvolvement(option.id)}
                disabled={sending}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <textarea
          id={`${id}-context`}
          aria-label={`More context for the ${event.showName} team`}
          className={cn(FIELD, "mt-3 min-h-[88px] resize-y")}
          placeholder="Share more context…"
          maxLength={2000}
          value={context}
          onChange={(e) => setContext(e.target.value)}
          disabled={sending}
        />
      </fieldset>

      <div className="flex flex-col gap-3">
        {status.kind === "error" && (
          <p className="text-[14px] text-red-600 dark:text-red-400" role="alert">
            {status.message}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto sm:self-start" disabled={sending}>
          <span className="flex items-center justify-center gap-2">
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Submit
          </span>
        </Button>
        <p className="text-[13px] text-dld-textMute">Your details go to the {event.showName} team.</p>
      </div>
    </form>
  );
}

/** `?preview=code` / `?preview=thanks` in the address, else nothing. */
function readPreview(): PanelPreview | undefined {
  const preview = new URLSearchParams(window.location.search).get("preview");
  return preview === "code" || preview === "thanks" ? preview : undefined;
}

/**
 * The form on its event's own page. `?preview=` (an internal look at the screens after Submit) is
 * read in the browser after hydration, not on the server, so the saved page holds the form itself
 * (docs/routes/events.md). With the switch set, the form shows for a frame, then the preview screen.
 */
export function PanelFormOnPage({ event, podcastSlug }: { event: PodcastEvent; podcastSlug: string }) {
  const preview = useSyncExternalStore(noopSubscribe, readPreview, () => undefined);
  return <PanelForm key={preview ?? "form"} event={event} podcastSlug={podcastSlug} podcastArt={event.art} source="page" preview={preview} />;
}
