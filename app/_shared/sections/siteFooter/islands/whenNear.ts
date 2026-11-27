/**
 * Runs `then` once `el` comes within `margin` of the viewport (at once where
 * IntersectionObserver is missing). The footer's lazy islands fetch their code
 * with it, so a reader who never scrolls down never downloads them. Returns
 * the cleanup for an effect.
 */
export function whenNear(el: Element | null, then: () => void, margin = "900px 0px"): () => void {
  if (!el) return () => {};
  if (typeof IntersectionObserver === "undefined") {
    then();
    return () => {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      then();
    },
    { rootMargin: margin },
  );
  io.observe(el);
  return () => io.disconnect();
}
