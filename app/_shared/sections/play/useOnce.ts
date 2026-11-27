import { useState } from "react";

/**
 * True from the first render where `on` was true, for good: a lazily loaded sheet mounts the first
 * time it is asked for and then stays mounted, so its own exit animation still plays (page.md §7).
 */
export function useOnce(on: boolean): boolean {
  const [seen, setSeen] = useState(on);
  if (on && !seen) setSeen(true);
  return seen || on;
}
