"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? "⌘" : "Ctrl";

/** The search shortcut's modifier key: "Ctrl" in the static shell, "⌘" on Apple devices once hydrated. */
export function ModKey() {
  return <>{useSyncExternalStore(noop, isApple, () => "Ctrl")}</>;
}
