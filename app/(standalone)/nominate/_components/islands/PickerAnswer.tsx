"use client";

import { useLayoutEffect } from "react";
import * as reads from "./pickerReads";
import type { PickerPair } from "./PickerStage";

/**
 * Hands the page's own answer for its URL's pair (`PickerHoles.tsx`) to the picker's reads, under
 * the keys the picker asks them by, so no Server Action asks them again: the pair's read (a whole
 * pair) or the one side's mark, each mark also kept under the URL's slug, and the answer itself
 * (`servedKey`), which tells `PickerStage` its holes answered. A null answer (the holes could not
 * read it) lets the picker ask for itself. Renders nothing.
 */
export function PublishPickerAnswer({
  pairQuery,
  guest,
  podcast,
  whole,
  answer,
}: {
  /** `pickerPairQuery` of the URL. */
  pairQuery: string;
  /** The URL's speaker slug (null for a web pick, whose mark comes from the URL). */
  guest: string | null;
  podcast: string | null;
  /** The URL names both sides. */
  whole: boolean;
  answer: PickerPair | null;
}) {
  // An effect, never render: the reads are module state, and on the server they would be every request's.
  useLayoutEffect(() => {
    if (answer) {
      if (guest && answer.marks.speaker) reads.rememberMark("speaker", answer.marks.speaker, guest);
      if (podcast && answer.marks.show) reads.rememberMark("show", answer.marks.show, podcast);
      if (whole) reads.seed(reads.pairKey(pairQuery), answer);
      else reads.seed(reads.marksKey(guest, podcast), answer.marks);
    }
    reads.seed(reads.servedKey(pairQuery), answer);
  }, [pairQuery, guest, podcast, whole, answer]);
  return null;
}
