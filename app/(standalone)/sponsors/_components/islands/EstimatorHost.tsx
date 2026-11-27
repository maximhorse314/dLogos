"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { EstimatorNomination } from "../../_lib/types";

const Estimator = dynamic(() => import("./Estimator").then((m) => m.Estimator), { ssr: false, loading: () => null });

/**
 * Opens the estimator from any `[data-estimate]` link (its value is the analytics surface). The
 * estimator's code loads on the first such click (docs/playbooks/page.md §7); once loaded it stays
 * mounted, so a buyer who closes it and opens it again keeps their picks.
 */
export function EstimatorHost({ nominations, topics }: { nominations: EstimatorNomination[]; topics: { name: string; count: number }[] }) {
  const [opened, setOpened] = useState<{ open: boolean; surface: string } | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const trigger = (event.target as Element | null)?.closest?.<HTMLElement>("[data-estimate]");
      if (!trigger) return;
      event.preventDefault();
      const surface = trigger.dataset.estimate || "unknown";
      setOpened({ open: true, surface });
      captureEvent(ANALYTICS_EVENTS.sponsors.estimatorOpened, { surface });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  if (!opened) return null;
  return (
    <Estimator
      nominations={nominations}
      topics={topics}
      open={opened.open}
      surface={opened.surface}
      onClose={() => setOpened((o) => (o ? { ...o, open: false } : o))}
    />
  );
}
