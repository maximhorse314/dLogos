import type { Ref } from "react";
import { isGreek } from "../_lib/wordField";
import s from "./about.module.css";

/**
 * The hero's word field as markup: the first word as text (`fieldFallback`) under an empty
 * canvas. The server renders it (in the HTML, no JavaScript) and `islands/WordField.tsx` renders
 * this same view with its refs and draws on the canvas; the text fades out once the canvas has
 * drawn (`data-live`), so a failed script still shows it.
 */
export function WordFieldView({
  words,
  hint,
  wrapRef,
  canvasRef,
}: {
  words: readonly string[];
  hint?: string;
  wrapRef?: Ref<HTMLDivElement>;
  canvasRef?: Ref<HTMLCanvasElement>;
}) {
  const turns = words.length > 1;
  return (
    <div
      ref={wrapRef}
      className={s.field}
      title={turns ? hint : undefined}
      data-word-field=""
      data-turns={turns ? "" : undefined}
    >
      <span className={isGreek(words[0] ?? "") ? `${s.fieldFallback} ${s.fieldFallbackGreek}` : s.fieldFallback} aria-hidden="true">
        {words[0]}
      </span>
      <canvas ref={canvasRef} className={s.fieldCanvas} aria-hidden="true" />
    </div>
  );
}
