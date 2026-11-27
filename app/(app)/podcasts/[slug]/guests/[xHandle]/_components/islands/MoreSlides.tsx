"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The end of a paginated scroll-snap carousel. Sits after the last rendered
 * slide; when the fan scrolls to within half a view of it, it asks its Server
 * Action for the next page and is replaced by those slides — which end with
 * the next `MoreSlides` if there are more. So only the slides the fan scrolls
 * towards are ever rendered or sent, a page at a time.
 */
export function MoreSlides({ action }: { action: () => Promise<React.ReactNode> }) {
  const [slides, setSlides] = useState<React.ReactNode>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        action().then(setSlides, (error) => console.error("[nomination] carousel page failed", error));
      },
      { root: el.closest("[data-carousel-track]"), rootMargin: "0px 50% 0px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [action]);

  return slides ?? <div ref={ref} aria-hidden className="w-px shrink-0" />;
}
