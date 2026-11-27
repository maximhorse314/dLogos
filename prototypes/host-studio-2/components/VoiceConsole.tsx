"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Send } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { answerStudioQuestion, VOICE_QUESTIONS } from "./studioLogic";
import type { VoiceAnswer } from "./studioLogic";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface VoiceConsoleProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/** How long the simulated listen runs before the question resolves. */
const LISTEN_MS = 1400;

/**
 * Ask the studio a question out loud.
 *
 * Simulated end to end: no microphone is opened, no permission is requested,
 * nothing leaves the page, and the panel says all three on screen. What is NOT
 * simulated is the answer: every figure is computed from the studio's own rows
 * by answerStudioQuestion(), so the number it reads back is the number on the
 * screen behind it. A canned sentence with a canned figure would make the whole
 * surface untrustworthy the first time someone checked one.
 *
 * The listening state runs on a TIMER rather than an animation callback: a
 * background tab pauses animations, and a state machine gated on one would
 * deadlock there (team gotcha g50). The typed field is not a fallback bolted
 * on for accessibility either, it is the same path with no wait.
 */
export function VoiceConsole({ studio, onNavigate }: VoiceConsoleProps) {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [answer, setAnswer] = useState<VoiceAnswer | null>(null);
  const timer = useRef<number | null>(null);
  const spoken = useRef(0);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const resolve = useCallback(
    (question: string) => {
      setHeard(question);
      setAnswer(answerStudioQuestion(question, studio.data, studio.guests));
    },
    [studio.data, studio.guests]
  );

  /**
   * The mic: a held pause, then one of the questions it can actually answer.
   * It walks the list rather than always hearing the first one, so pressing it
   * twice does not look like the panel is stuck.
   */
  const listen = () => {
    clearTimer();
    setAnswer(null);
    setListening(true);
    const i = spoken.current % VOICE_QUESTIONS.length;
    spoken.current += 1;
    const question = VOICE_QUESTIONS[i]?.question ?? "How much is pledged?";
    timer.current = window.setTimeout(() => {
      setListening(false);
      resolve(question);
    }, LISTEN_MS);
  };

  const close = () => {
    clearTimer();
    setListening(false);
    setOpen(false);
  };

  const ask = (question: string) => {
    clearTimer();
    setListening(false);
    resolve(question);
  };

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

      <V3ResponsiveModal
        isOpen={open}
        onClose={close}
        title="Ask your studio"
        maxWidth="max-w-lg"
      >
        <div data-voice-panel className="space-y-5 px-6 pb-8">
          <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            A simulated preview. No microphone is opened and nothing is sent anywhere. The answers are computed
            from this studio&rsquo;s own rows, so the figures match the screens behind this panel.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" data-voice-listen onClick={listen}>
              <Mic className="mr-1.5 h-3.5 w-3.5" />
              {listening ? "Listening" : "Hold to ask"}
            </Button>
            {listening && (
              <span
                data-voice-listening
                className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-dld-violet" aria-hidden />
                Listening, simulated
              </span>
            )}
          </div>

          <div>
            <span className="block text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
              Questions it can answer
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {VOICE_QUESTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  data-voice-question={q.id}
                  onClick={() => ask(q.question)}
                  className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-gray-900 dark:border-white/10 dark:text-gray-300 dark:hover:text-white"
                >
                  {q.question}
                </button>
              ))}
            </div>
          </div>

          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) ask(typed);
            }}
          >
            <input
              type="text"
              aria-label="Type your question"
              data-voice-input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Or type it"
              className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
            />
            <Button size="sm" type="submit" data-voice-send>
              <Send className="mr-1.5 h-3.5 w-3.5" /> Ask
            </Button>
          </form>

          {answer && (
            <div
              data-voice-answer={answer.id}
              className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                You asked
              </div>
              <p className="mt-1 text-sm font-medium text-gray-900 dark:text-white">{heard}</p>
              <p
                data-voice-answer-text
                className="mt-3 text-[15px] leading-relaxed text-gray-700 dark:text-gray-200"
              >
                {answer.answer}
              </p>
              {answer.tab && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  data-voice-goto={answer.tab}
                  onClick={() => {
                    onNavigate(answer.tab as StudioTabId);
                    close();
                  }}
                >
                  Show me
                </Button>
              )}
            </div>
          )}

          <p className="text-xs text-gray-400 dark:text-gray-500">
            Prototype: the real studio listens, this one waits {LISTEN_MS / 1000} seconds and answers from the
            same data you are looking at.
          </p>
        </div>
      </V3ResponsiveModal>
    </>
  );
}
