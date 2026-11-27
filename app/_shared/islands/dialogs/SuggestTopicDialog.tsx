"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal, useFormState, useFormStatus } from "react-dom";
import { Loader2, X } from "lucide-react";
import s from "./topicModal.module.css";
import { suggestTopic, type SuggestTopicState, type SuggestTopicTarget } from "../../lib/topicActions";

/**
 * "Suggest a topic or question" — the look of the Pages route's
 * the Pages topic modal (its own CSS module, same markup), submitting through the
 * `suggestTopic` Server Action (`POST /api/v2/topics`) instead of `useTopics`.
 * The action revalidates the route, so the new row is in the list on close.
 *
 * Kept from the original: the Topic/Question toggle, "questions end with a
 * question mark", the counter, Escape and Cmd/Ctrl+Enter. Not kept: the Tab
 * focus trap.
 *
 * Shared by every page with a Shape section: the page passes its target (a
 * pair on a nomination page, the show alone on a podcast page), the guest's
 * name for the prompt, and any text to start from ("Ask the Host").
 */

const MAX_LENGTH = 500;
const INITIAL: SuggestTopicState = { status: "idle", message: "" };

type ShapeType = "statement" | "question";

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={s.primary} disabled={disabled || pending}>
      {pending ? (
        <>
          <Loader2 size={17} className={s.spin} aria-hidden="true" />
          Adding
        </>
      ) : (
        "Add to the board"
      )}
    </button>
  );
}

export function SuggestTopicDialog({
  target,
  guestName,
  initialText,
  onClose,
}: {
  target: Omit<SuggestTopicTarget, "path">;
  guestName?: string | null;
  initialText?: string;
  onClose: () => void;
}) {
  const [type, setType] = useState<ShapeType>(initialText?.trim().endsWith("?") ? "question" : "statement");
  const [text, setText] = useState(initialText ?? "");
  const [showQuestionMarkHint, setShowQuestionMarkHint] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const path = typeof window === "undefined" ? "" : window.location.pathname;

  const [state, formAction] = useFormState(
    suggestTopic.bind(null, { ...target, path }),
    INITIAL,
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement;
    fieldRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  // The host passes a fresh `onClose` every render; only a new result should toast.
  const closeOnSuccess = useEffectEvent(() => onClose());
  useEffect(() => {
    if (state.status === "idle") return;
    void import("sonner").then(({ toast }) => {
      if (state.status === "success") toast.success(state.message);
      else toast.error(state.message);
    });
    if (state.status === "success") closeOnSuccess();
  }, [state]);

  const isQuestion = type === "question";
  const forWhom = guestName ? ` for ${guestName}` : "";

  return createPortal(
    <div
      tabIndex={-1}
      className={s.root}
      role="dialog"
      aria-modal="true"
      aria-label="Shape this conversation"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          formRef.current?.requestSubmit();
        }
      }}
    >
      <button type="button" className={s.close} onClick={onClose} aria-label="Close">
        <X size={18} aria-hidden="true" />
      </button>

      <form
        ref={formRef}
        className={s.inner}
        action={formAction}
        onSubmit={(event) => {
          // Same rule the original enforces before submitting.
          if (isQuestion && !text.trim().endsWith("?")) {
            event.preventDefault();
            setShowQuestionMarkHint(true);
          }
        }}
      >
        <div className={s.arch} aria-hidden="true" />
        <p className={s.eyebrow}>Topics and questions</p>
        <h2 className={s.heading}>Shape this conversation.</h2>
        <p className={s.sub}>
          {isQuestion ? `Ask what you want answered${forWhom}.` : `Suggest what you want covered${forWhom}.`}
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
        <input type="hidden" name="type" value={type} />

        <textarea
          ref={fieldRef}
          name="title"
          className={s.field}
          maxLength={MAX_LENGTH}
          aria-label={isQuestion ? "Your question" : "Your topic"}
          placeholder={isQuestion ? "What would you like answered?" : "What would you like covered?"}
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
          <SubmitButton disabled={text.trim().length === 0} />
          <button type="button" className={s.quiet} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
