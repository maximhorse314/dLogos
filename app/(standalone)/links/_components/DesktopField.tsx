"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const DiscourseField = dynamic(() => import("./field/DiscourseField").then((m) => m.DiscourseField), { ssr: false });

/** Wide enough for an orb and its vortex in each margin, with a mouse to hover them. */
const DESKTOP = "(min-width: 1200px) and (hover: hover) and (pointer: fine)";

/**
 * Mounts the discourse-market field on desktop only, after the page has
 * loaded. A phone, a tablet or a narrow window never downloads its code.
 */
export function DesktopField() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const decide = () => setOn(mq.matches);
    const begin = () => {
      decide();
      mq.addEventListener("change", decide);
    };
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
    return () => {
      window.removeEventListener("load", begin);
      mq.removeEventListener("change", decide);
    };
  }, []);

  return on ? <DiscourseField /> : null;
}
