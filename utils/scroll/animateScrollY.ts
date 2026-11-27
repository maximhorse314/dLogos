// Find the nearest scrollable ancestor of `el`, walking up the DOM. Used by
// the slow ?f= scroll because mobile and desktop use different scroll
// containers (desktop: [data-app-shell-main], mobile: an unmarked wrapper).
// Returns null when no ancestor is actually scrollable — caller should fall
// back to el.scrollIntoView so the browser picks the surface itself.
export function getScrollParent(el: HTMLElement): HTMLElement | Window | null {
  let parent: HTMLElement | null = el.parentElement;
  while (parent) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    const isScrollable =
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight;
    if (isScrollable) return parent;
    parent = parent.parentElement;
  }
  if (document.documentElement.scrollHeight > window.innerHeight) return window;
  return null;
}

// Custom-eased scroll animation. Native `scrollTo({ behavior: "smooth" })` is
// short and snappy (~300-500ms) which feels like a jump for long deep-link
// scrolls; this runs over a controllable duration with cosine ease-in-out.
export function animateScrollY(target: HTMLElement | Window, toY: number, duration: number) {
  const isWindow = target === window;
  const getY = () => isWindow ? window.scrollY : (target as HTMLElement).scrollTop;
  const setY = (y: number) => {
    if (isWindow) window.scrollTo(0, y);
    else (target as HTMLElement).scrollTo(0, y);
  };
  const fromY = getY();
  const distance = toY - fromY;
  if (Math.abs(distance) < 1) return;
  const ease = (t: number) => 0.5 * (1 - Math.cos(Math.PI * t));
  let startTime: number | null = null;
  const tick = (now: number) => {
    if (startTime === null) startTime = now;
    const progress = Math.min((now - startTime) / duration, 1);
    setY(fromY + distance * ease(progress));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
