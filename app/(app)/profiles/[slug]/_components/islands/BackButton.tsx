"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import s from "../fanProfile.module.css";

/**
 * The fan view's "Back" — `FanProfileView`'s: history back when there is
 * somewhere to go back to. It is a real link to the speakers index underneath,
 * so a first visit (or no JS) still goes somewhere — the original's fallback,
 * `/profiles`, has no page.
 */
export function BackButton() {
  const router = useRouter();
  return (
    <a
      href={"/speakers"}
      className={s.back}
      onClick={(event) => {
        if (window.history.length <= 1) return;
        event.preventDefault();
        router.back();
      }}
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      Back
    </a>
  );
}
