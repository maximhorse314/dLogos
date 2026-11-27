/**
 * Locks page scroll (html + body) and returns the matching unlock.
 *
 * Nestable: the mobile nav sheet and the sign-in modal can both be open at
 * once, in either order (the nav bar's own "Sign in" button doesn't close
 * the sheet first, and the sheet's burger stays keyboard-reachable even
 * while the modal's overlay covers it). Whichever calls this second must
 * not undo the first one's lock when it closes, and whichever closes last
 * must restore the values that were really there before either of them
 * opened, not whatever it happened to see when it opened.
 *
 * A same-value guard on close ("only restore if the value is still exactly
 * what I set") does not work here: locking is idempotent, so every caller
 * sets the same "hidden", and that string alone can't tell "I'm still the
 * only one holding this" from "someone opened after me and is still
 * holding it" — it lets whichever opened first release out from under one
 * that opened later and is still open. What that's missing is nesting
 * depth, so this keeps a plain call count: only the first call records the
 * real starting values, only the call that brings the count back to zero
 * restores them. That makes the restore depend on how many callers are
 * still open, not on which order they opened or closed in.
 */

let depth = 0;
let prevHtmlOverflow = "";
let prevBodyOverflow = "";

export function lockScroll(): () => void {
  if (depth === 0) {
    prevHtmlOverflow = document.documentElement.style.overflow;
    prevBodyOverflow = document.body.style.overflow;
  }
  depth += 1;
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";

  let released = false;
  return () => {
    if (released) return;
    released = true;
    depth = Math.max(0, depth - 1);
    if (depth === 0) {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    }
  };
}
