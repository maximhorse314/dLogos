import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { mutate as globalMutate } from "swr";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { useTopics } from "@/hooks/useTopics";
import type { Topic } from "@/interfaces/podcast";
import s from "@/app/_shared/islands/dialogs/topicModal.module.css";

/**
 * The add-a-topic / ask-a-question takeover, in the delphi register.
 *
 * Replaces the old-register dialogs (components/AtomicTopics.tsx and the
 * UniversalShare shape step) for the nomination page's Topics & Questions
 * section. One heading, one type toggle, one generous input, one violet
 * submit — the same two things a fan could shape before, with the chrome
 * that used to sit around them removed.
 *
 * PRESENTATION is modelled on components/nominate/NominateModal.tsx: a
 * full-viewport takeover with Escape, a focus trap, initial focus, focus
 * restoration and a scroll lock. It is deliberately NOT V3ResponsiveModal,
 * which renders its children twice (desktop + a hidden mobile drawer) and
 * would give focus to a second copy of this form nobody can see.
 *
 * SUBMISSION is unchanged. It goes through `useTopics().createTopic`, the
 * exact call `AtomicTopics` makes — POST /api/v2/topics — so the X-less
 * nominee attribution rules, the fail-closed guard and the error toasts all
 * come along rather than being restated here. No new endpoint, and no new
 * analytics event: topic creation has never fired one (there is no key for
 * it in ANALYTICS_EVENTS), and minting one here would be a new event name
 * outside the chokepoint this task is not the place to add.
 */

export type ShapeType = "statement" | "question";

export interface DelphiTopicModalProps {
  open: boolean;
  onClose: () => void;
  podcastId?: string;
  /** The nominee's X handle, when they have one. */
  speakerXHandle?: string;
  /** Canonical speaker identity; the only one an X-less nominee has. */
  speakerProfileId?: string;
  /** Used in the subheading, so the fan can see who they are shaping for. */
  guestName?: string;
  /** Which side the toggle opens on. */
  initialType?: ShapeType;
  /** Called instead of submitting when the fan is not signed in. */
  onAuthRequired?: () => void;
  /** The created row, for callers that keep their own local state. */
  onSubmitted?: (topic: Topic) => void;
}

/** Everything focusable inside the dialog, in document order. */
const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

/** CreateTopicSchema's own ceiling. Stated here so the counter cannot drift from it. */
const MAX_LENGTH = 500;

/**
 * Revalidate every topics list on the page. `createTopic`'s own `mutate` is
 * bound to THIS hook's key, and the section that renders the list uses its
 * own type-scoped keys, so without this a submitted topic would not appear
 * until the next navigation.
 */
function revalidateTopicLists() {
  return globalMutate(
    (key: unknown) => {
      const url = Array.isArray(key) ? key[0] : key;
      return typeof url === "string" && url.startsWith("/api/v2/topics");
    },
    undefined,
    { revalidate: true },
  );
}

export function DelphiTopicModal({
  open,
  onClose,
  podcastId,
  speakerXHandle,
  speakerProfileId,
  guestName,
  initialType = "statement",
  onAuthRequired,
  onSubmitted,
}: DelphiTopicModalProps) {
  const { userSignedIn, userInfo } = useAuthState();
  const [mounted, setMounted] = useState(false);
  const [type, setType] = useState<ShapeType>(initialType);
  const [text, setText] = useState("");
  const [showQuestionMarkHint, setShowQuestionMarkHint] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const openerRef = useRef<Element | null>(null);

  // `enabled: false` — this modal never renders a list, so it must not fire
  // the section's query a second time. The create mutation runs off its own
  // constant key and is unaffected.
  const { createTopic } = useTopics({
    podcastId,
    speakerXHandle,
    speakerProfileId,
    enabled: false,
  });

  useEffect(() => setMounted(true), []);

  // Reset per open, so a dismissed draft never reappears under a different guest.
  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setText("");
    setShowQuestionMarkHint(false);
    setIsSubmitting(false);
  }, [open, initialType]);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;

    // Restored to whatever it was, not to "", so a page that had its own
    // overflow set does not silently lose it.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Focus the input, not the surface: this modal is one field, and landing
    // in it is what the fan came to do.
    fieldRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      const opener = openerRef.current;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  const handleSubmit = useCallback(async () => {
    const title = text.trim();
    if (!title || isSubmitting) return;

    // Same rule the old question dialog enforced: a question that is not
    // phrased as one reads as a topic once it is on the board.
    if (type === "question" && !title.endsWith("?")) {
      setShowQuestionMarkHint(true);
      return;
    }

    if (!userSignedIn || !userInfo?.id) {
      if (onAuthRequired) {
        onAuthRequired();
        return;
      }
      toast({
        title: "Sign in required",
        description: "Please sign in to suggest topics or questions.",
      });
      return;
    }

    setIsSubmitting(true);
    const created = await createTopic({
      type,
      title,
      podcastId,
      speakerXHandle,
      speakerProfileId,
    });
    setIsSubmitting(false);

    // `createTopic` already toasts its own failures. A null here means it
    // said so, so closing would hide the reason.
    if (!created) return;

    toast({
      title: created.type === "question" ? "Question added" : "Topic added",
      description: "It is on the board for this conversation.",
    });
    onSubmitted?.(created);
    void revalidateTopicLists();
    setText("");
    onClose();
  }, [
    text,
    type,
    isSubmitting,
    userSignedIn,
    userInfo?.id,
    onAuthRequired,
    createTopic,
    podcastId,
    speakerXHandle,
    speakerProfileId,
    onSubmitted,
    onClose,
  ]);

  /*
   * Escape and the focus trap, guarded by DOM CONTAINMENT rather than by
   * where the handler is attached — the reason NominateModal gives: React
   * portal events bubble along the REACT tree, not the DOM tree (g135), so a
   * nested dialog's keystrokes would otherwise reach this handler and close
   * the takeover underneath it.
   */
  const onSurfaceKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const surfaceNode = surfaceRef.current;
      if (!surfaceNode || !surfaceNode.contains(event.target as Node)) return;

      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }

      // Cmd/Ctrl+Enter submits from the field, the usual affordance for a
      // textarea whose Enter has to stay a newline.
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void handleSubmit();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = Array.from(surfaceNode.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    },
    [onClose, handleSubmit],
  );

  if (!open || !mounted) return null;

  const isQuestion = type === "question";
  const canSubmit = text.trim().length > 0 && !isSubmitting;
  const forWhom = guestName ? ` for ${guestName}` : "";

  return createPortal(
    <div
      ref={surfaceRef}
      tabIndex={-1}
      className={s.root}
      role="dialog"
      aria-modal="true"
      aria-label="Shape this conversation"
      data-delphi-topic-modal
      onKeyDown={onSurfaceKeyDown}
    >
      <button type="button" className={s.close} onClick={onClose} aria-label="Close">
        <X size={18} aria-hidden="true" />
      </button>

      <div className={s.inner}>
        <div className={s.arch} aria-hidden="true" />
        <p className={s.eyebrow}>Topics and questions</p>
        <h2 className={s.heading}>Shape this conversation.</h2>
        <p className={s.sub}>
          {isQuestion
            ? `Ask what you want answered${forWhom}.`
            : `Suggest what you want covered${forWhom}.`}
        </p>

        <div className={s.seg} role="radiogroup" aria-label="What are you adding">
          <button
            type="button"
            role="radio"
            aria-checked={!isQuestion}
            className={`${s.segBtn} ${!isQuestion ? s.segBtnOn : ""}`}
            onClick={() => {
              setType("statement");
              setShowQuestionMarkHint(false);
            }}
          >
            Topic
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={isQuestion}
            className={`${s.segBtn} ${isQuestion ? s.segBtnOn : ""}`}
            onClick={() => setType("question")}
          >
            Question
          </button>
        </div>

        <textarea
          ref={fieldRef}
          className={s.field}
          maxLength={MAX_LENGTH}
          aria-label={isQuestion ? "Your question" : "Your topic"}
          placeholder={
            isQuestion
              ? "What would you like answered?"
              : "What would you like covered?"
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim().endsWith("?")) setShowQuestionMarkHint(false);
          }}
        />

        <div className={s.meta}>
          {showQuestionMarkHint && !text.trim().endsWith("?") ? (
            <span className={s.hint} role="status">
              Questions end with a question mark.
            </span>
          ) : null}
          {text.length > 0 ? (
            <span className={s.count}>
              {text.length} / {MAX_LENGTH}
            </span>
          ) : null}
        </div>

        <div className={s.actions}>
          <button
            type="button"
            className={s.primary}
            onClick={handleSubmit}
            disabled={!canSubmit}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={17} className={s.spin} aria-hidden="true" />
                Adding
              </>
            ) : (
              "Add to the board"
            )}
          </button>
          <button type="button" className={s.quiet} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default DelphiTopicModal;
