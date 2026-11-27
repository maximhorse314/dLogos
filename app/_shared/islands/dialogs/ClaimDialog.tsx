"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Calendar, Check, ExternalLink, Mail, X } from "lucide-react";
import type { Podcast } from "@/interfaces/podcast";
import { renderableImage } from "@/lib/images/renderable";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { toast } from "@/components/ui/use-toast";
import s from "@/app/_shared/styles/explore.module.css";
import p from "@/app/_shared/styles/podcasters.module.css";
import { CLAIM_COPY, TEAM_MEMBER } from "@/lib/podcasters/data";
import { PersonMark, ShowMark } from "@/app/_shared/sections/nominationCard/Marks";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import type { PodcastActivity } from "@/services/discovery";
import { loadClaimActivity, sendClaimInquiry } from "./claimActions";

/**
 * THE claim dialog for the App Router — the App copy of
 * `components/podcasters-delphi/ClaimModal.tsx` (same markup, stylesheets,
 * copy and analytics): the show, its real fan activity, Brian's Cal embed and
 * an email fallback. Mounted by `/for-hosts` (show search) and the podcast
 * page's claim banner (it needs only `{ id, name, slug, image_url }`).
 *
 * What changed from the Pages modal:
 * - **No `next/router`, no SWR, no TanStack, no API calls.** The fan-activity
 *   counts are one Server Action (`claimActions.ts`, `services/showcase`),
 *   read once when the dialog opens. "View your podcast page" goes through
 *   `lib/routes` (the App Router podcast page when migrated, else a hard
 *   navigation).
 * - **No state set in effects** (React Compiler rules): theme is read once on
 *   open, the mobile breakpoint is a `useSyncExternalStore`, and the portal
 *   needs no `mounted` flag because this module only ever renders on the client
 *   (a lazily loaded dialog chunk).
 * - The claim inquiry is a Server Action (`sendClaimInquiry`): a `feedbacks`
 *   row and a Slack message, under the feedback route's own per-IP limit, and
 *   captured on the server (`podcasters.claimSubmitted`).
 */

export type ClaimPodcast = Pick<Podcast, "id" | "name" | "slug" | "image_url">;

/**
 * Where the dialog is mounted. It decides whether "View your podcast page" is
 * offered (pointless on that page) and the `surface` on the claim analytics,
 * so /for-hosts and the podcast page banner stay one PostHog series.
 */
export type ClaimDialogMount = "podcasters" | "podcast_page";

const ANALYTICS_SURFACE: Record<ClaimDialogMount, string> = {
  podcasters: "claim_modal",
  podcast_page: "podcast_page_banner",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_MAX = 768;

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The show's real fan activity, if it has any. Renders nothing while loading
 * and nothing at zero: a claim page telling a host "0 votes, 0 questions" is
 * an argument against claiming, and an empty row reads as a broken widget.
 */
function PodcastActivity({ podcastId }: { podcastId: string }) {
  const [activity, setActivity] = useState<{ podcastId: string; counts: PodcastActivity } | null>(null);

  useEffect(() => {
    let alive = true;
    void loadClaimActivity(podcastId)
      .then((result) => {
        if (alive && result.success && result.data) setActivity({ podcastId, counts: result.data });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [podcastId]);

  if (!activity || activity.podcastId !== podcastId) return null;
  const { votes, statements, questions } = activity.counts;

  const rows = [
    votes > 0 && { key: "votes", value: votes, label: "fan votes" },
    statements > 0 && { key: "topics", value: statements, label: "topic suggestions" },
    questions > 0 && { key: "questions", value: questions, label: "questions" },
  ].filter(Boolean) as { key: string; value: number; label: string }[];

  if (rows.length === 0) return null;

  return (
    <div className={p.modalActivity}>
      <div className={p.modalActivityHead}>Your listeners are already on dLogos.</div>
      <div className={p.modalActivityRow}>
        {rows.map((row) => (
          <div key={row.key} className={p.modalActivityItem}>
            <span className={p.modalActivityN}>{row.value.toLocaleString("en-US")}</span>
            <span className={p.modalActivityL}>{row.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ClaimDialog({
  podcast,
  onClose,
  mountedOn = "podcasters",
}: {
  podcast: ClaimPodcast;
  onClose: () => void;
  mountedOn?: ClaimDialogMount;
}) {
  const router = useRouter();
  const surface = ANALYTICS_SURFACE[mountedOn];
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const isMobile = useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth < MOBILE_MAX,
    () => false,
  );
  // Cal's iframe cannot read our tokens, so it is told the theme explicitly —
  // read once, when the dialog opens.
  const [isDark] = useState(() => typeof document !== "undefined" && document.documentElement.classList.contains("dark"));

  // Lock the page behind the modal, and restore the exact scroll position on
  // close (position:fixed on <body> otherwise jumps the reader to the top).
  useEffect(() => {
    const y = window.scrollY;
    const { body } = document;
    body.style.position = "fixed";
    body.style.top = `-${y}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.classList.add("modal-open");
    return () => {
      body.style.position = "";
      body.style.top = "";
      body.style.width = "";
      body.style.overflow = "";
      body.classList.remove("modal-open");
      window.scrollTo(0, y);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const openPodcastPage = () => {
    onClose();
    router.push(`/podcasts/${podcast.slug}`);
  };

  const submitEmail = async () => {
    const trimmed = email.trim();
    if (!trimmed) return;
    if (!EMAIL_RE.test(trimmed)) {
      toast({
        title: "Invalid email",
        description: "Please enter a valid email address.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    const result = await sendClaimInquiry({ podcastName: podcast.name, podcastSlug: podcast.slug, email: trimmed, surface }).catch(() => null);
    setSubmitting(false);
    if (result?.success) setSubmitted(true);
    else toast({ title: "Could not send that", description: result?.message || "Something went wrong. Please try again.", variant: "destructive" });
  };

  if (typeof document === "undefined") return null;

  const calUrl = `${TEAM_MEMBER.calUrl}?embed=true&layout=month_view&theme=${isDark ? "dark" : "light"}`;

  const dialog = (
    <div
      className={`${s.root} ${p.modalScrim}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Claim ${podcast.name || "your podcast"}`}
      onClick={onClose}
    >
      <div className={p.modal} onClick={(e) => e.stopPropagation()}>
        <div className={p.modalHead}>
          <h2 className={p.modalTitle}>Claim your podcast</h2>
          <button type="button" className={p.modalClose} onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className={p.modalBody}>
          <p className={p.modalLead}>{CLAIM_COPY.why}</p>

          <div className={p.modalPod}>
            <span className={p.modalPodArt}>
              <ShowMark name={podcast.name || "Podcast"} image={renderableImage(podcast.image_url, "show")} />
            </span>
            <div>
              <div className={p.modalPodName}>{podcast.name}</div>
              <div className={p.modalPodMeta}>Your podcast on dLogos</div>
            </div>
          </div>

          <PodcastActivity podcastId={podcast.id} />

          {mountedOn !== "podcast_page" && (
            <>
              <button type="button" className={p.modalLink} onClick={openPodcastPage}>
                <ExternalLink className={p.modalLinkIcon} size={18} aria-hidden="true" />
                <span>
                  <span className={p.modalLinkTitle}>View your podcast page</span>
                  <span className={p.modalLinkSub}>See nominations, votes, and fan activity</span>
                </span>
              </button>

              <div className={p.modalRule}>or get started with us</div>
            </>
          )}

          <div className={p.modalPerson}>
            <span className={p.modalPersonMark}>
              <PersonMark name={TEAM_MEMBER.name} image={TEAM_MEMBER.imageUrl} />
            </span>
            <div>
              <div className={p.modalPersonName}>{TEAM_MEMBER.name}</div>
              <div className={p.modalPersonRole}>{TEAM_MEMBER.role} at dLogos</div>
            </div>
          </div>

          <div>
            <div className={p.modalFieldHead}>
              <Calendar className={p.modalFieldIcon} size={16} aria-hidden="true" />
              Book a call
            </div>
            {isMobile ? (
              <a
                href={TEAM_MEMBER.calUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={s.btnPrimary}
                style={{ width: "100%" }}
                onClick={() => captureEvent(ANALYTICS_EVENTS.podcasters.bookDemo, { surface })}
              >
                Schedule a 30-minute call
              </a>
            ) : (
              <iframe
                src={calUrl}
                className={p.modalCal}
                loading="lazy"
                title={`Book a call with ${TEAM_MEMBER.name}`}
                onLoad={() => captureEvent(ANALYTICS_EVENTS.podcasters.bookDemo, { surface })}
              />
            )}
          </div>

          <div className={p.modalRule}>or</div>

          <div>
            <div className={p.modalFieldHead}>
              <Mail className={p.modalFieldIcon} size={16} aria-hidden="true" />
              Leave your email
            </div>
            {submitted ? (
              <p className={p.modalDone}>
                <Check size={17} aria-hidden="true" />
                We will be in touch.
              </p>
            ) : (
              <div className={p.modalEmailRow}>
                <input
                  type="email"
                  className={p.modalEmailInput}
                  placeholder="you@example.com"
                  aria-label="Your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitEmail()}
                />
                <button type="button" className={s.btnPrimary} onClick={submitEmail} disabled={submitting || !email.trim()}>
                  {submitting ? "Sending" : "Send"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // The toaster the invalid-email / failure toasts land in sits outside the
  // scrim, whose click closes the dialog.
  return (
    <>
      <LazyToaster />
      {createPortal(dialog, document.body)}
    </>
  );
}

export default ClaimDialog;
