"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Sparkles } from "lucide-react";
import { answerStudioQuestion, remainingVoiceQuestions, VOICE_QUESTIONS } from "./studioLogic";
import { SidePanel } from "./SidePanel";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface VoiceConsoleProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/** How long the simulated listen runs before the question resolves. */
const LISTEN_MS = 1400;

interface Turn {
  key: string;
  role: "you" | "studio";
  text: string;
  /** studio turns only: which rule answered, and where to go to check it. */
  answerId?: string;
  tab?: StudioTabId | null;
}

/**
 * Ask the studio a question, as a chat in the studio's own side panel.
 *
 * It was a centred modal, which was the wrong shape twice over: it covered the
 * board you are asking ABOUT, and a one-shot question-then-answer card cannot
 * hold a second question. As a SidePanel it is the same sheet every record
 * drawer uses, so the numbers stay on screen beside the answer, and the thread
 * accumulates the way a host actually works through a board.
 *
 * Simulated end to end: no microphone is opened, no permission is requested,
 * nothing leaves the page, and the panel says so. What is NOT simulated is the
 * answer: every figure is computed from the studio's own rows by
 * answerStudioQuestion(), so the number it reads back is the number on the
 * screen behind it. A canned sentence with a canned figure would make the whole
 * surface untrustworthy the first time someone checked one.
 *
 * The listening state runs on a TIMER rather than an animation callback: a
 * background tab pauses animations, and a state machine gated on one would
 * deadlock there (team gotcha g50). The typed field is not a fallback bolted on
 * for accessibility either, it is the same path with no wait.
 */
export function VoiceConsole({ studio, onNavigate }: VoiceConsoleProps) {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typed, setTyped] = useState("");
  const timer = useRef<number | null>(null);
  const spoken = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  /**
   * Pinned to the floor on every new turn. `scrollTop` directly, never
   * `behavior: "smooth"` — smooth scrolling is driven by the same frame loop a
   * hidden tab pauses, so the thread would silently stop following itself.
   */
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, listening]);

  const ask = useCallback(
    (raw: string) => {
      clearTimer();
      setListening(false);
      const question = raw.trim();
      if (!question) return;
      const a = answerStudioQuestion(question, studio.data, studio.guests);
      setTurns((prev) => [
        ...prev,
        { key: `you-${prev.length}`, role: "you", text: question },
        { key: `studio-${prev.length}`, role: "studio", text: a.answer, answerId: a.id, tab: a.tab },
      ]);
      setTyped("");
    },
    [clearTimer, studio.data, studio.guests]
  );

  const askedIds = turns.flatMap((t) => (t.answerId ? [t.answerId] : []));
  const suggestions = remainingVoiceQuestions(askedIds);

  /**
   * The mic: a held pause, then one of the questions it can actually answer.
   * It prefers one not yet asked and walks the list, so pressing it twice does
   * not look like the panel is stuck. Once every suggestion is spent it falls
   * back to the full set rather than going dead, which would read as broken.
   */
  const listen = () => {
    clearTimer();
    setListening(true);
    const pool = suggestions.length > 0 ? suggestions : VOICE_QUESTIONS;
    const question = pool[spoken.current % pool.length]?.question ?? "How much is pledged?";
    spoken.current += 1;
    timer.current = window.setTimeout(() => ask(question), LISTEN_MS);
  };

  const close = useCallback(() => {
    clearTimer();
    setListening(false);
    setOpen(false);
  }, [clearTimer]);

  return (
    <>
      <button
        type="button"
        aria-label="Ask the studio a question"
        title="Ask the studio a question"
        data-voice-open
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-dld-violet text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40"
      >
        <Mic className="h-5 w-5" />
      </button>

      {open && (
        <SidePanel
          name="voice-panel"
          id="ask"
          label="Ask your studio"
          kicker="Ask your studio"
          scrollRef={scrollRef}
          onClose={close}
          footer={
            <div className="space-y-2.5">
              {/* Suggestions sit WITH the composer rather than in the empty
                  state: they are as useful on the fifth question as the
                  first, and they retire as they are answered. */}
              {suggestions.length > 0 && (
                <div
                  data-voice-suggestions
                  className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [&::-webkit-scrollbar]:hidden"
                  style={{ scrollbarWidth: "none" } as React.CSSProperties}
                >
                  {suggestions.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      data-voice-question={q.id}
                      onClick={() => ask(q.question)}
                      className="flex-shrink-0 rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:text-gray-300 dark:hover:text-white"
                    >
                      {q.question}
                    </button>
                  ))}
                </div>
              )}

              <form
                className="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-2 focus-within:border-dld-violet/40 dark:border-white/10 dark:bg-gray-950"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(typed);
                }}
              >
                <button
                  type="button"
                  aria-label={listening ? "Listening" : "Hold to ask"}
                  title={listening ? "Listening" : "Hold to ask"}
                  data-voice-listen
                  data-voice-listening={listening ? "true" : "false"}
                  onClick={listen}
                  className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full transition-colors ${
                    listening
                      ? "bg-dld-violet/15 text-dld-violet dark:text-violet-300"
                      : "text-gray-400 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  <Mic className={`h-4 w-4 ${listening ? "animate-pulse" : ""}`} />
                </button>

                <input
                  type="text"
                  aria-label="Ask your studio a question"
                  data-voice-input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={listening ? "Listening, simulated" : "Ask about your own numbers"}
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none dark:text-white"
                />

                <button
                  type="submit"
                  aria-label="Ask"
                  data-voice-send
                  disabled={!typed.trim()}
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet text-white transition-opacity disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </form>

              <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                Simulated. No microphone is opened and nothing is sent anywhere. Every figure is computed from
                this studio&rsquo;s own rows, so it matches the screens behind this panel.
              </p>
            </div>
          }
        >
          {/* NOT `data-voice-panel`: SidePanel stamps that on the sheet itself
              (name="voice-panel"), so a probe for the thread would match the
              sheet instead — the same structural-selector ambiguity as g69. */}
          <div data-voice-thread className="space-y-4">
            {turns.length === 0 ? (
              <div data-voice-empty className="pt-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <p className="mt-3 text-[15px] leading-relaxed text-gray-700 dark:text-gray-200">
                  Ask about your own numbers. Pick one below, type it, or hold the mic.
                </p>
                <p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                  It answers {suggestions.length} questions off this studio&rsquo;s rows. Anything else and it
                  says so rather than guessing.
                </p>
              </div>
            ) : (
              turns.map((t) =>
                t.role === "you" ? (
                  <div key={t.key} data-voice-turn="you" className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-dld-violet px-3.5 py-2 text-sm leading-relaxed text-white">
                      {t.text}
                    </p>
                  </div>
                ) : (
                  <div key={t.key} data-voice-turn="studio" data-voice-answer={t.answerId}>
                    <p
                      data-voice-answer-text
                      className="max-w-[92%] rounded-2xl rounded-bl-md bg-gray-100 px-3.5 py-2.5 text-[15px] leading-relaxed text-gray-800 dark:bg-white/[0.06] dark:text-gray-100"
                    >
                      {t.text}
                    </p>
                    {t.tab && (
                      <button
                        type="button"
                        data-voice-goto={t.tab}
                        onClick={() => {
                          onNavigate(t.tab as StudioTabId);
                          close();
                        }}
                        className="mt-1.5 text-sm font-medium text-dld-violet hover:underline dark:text-violet-300"
                      >
                        Show me →
                      </button>
                    )}
                  </div>
                )
              )
            )}

            {listening && (
              <div data-voice-listening-row className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-dld-violet" aria-hidden />
                <span className="text-sm text-gray-500 dark:text-gray-400">Listening, simulated</span>
              </div>
            )}
          </div>
        </SidePanel>
      )}
    </>
  );
}
