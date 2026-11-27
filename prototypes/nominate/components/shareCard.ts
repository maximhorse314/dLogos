export * from "@/lib/nominate/shareCard";

/**
 * Frozen prototype stand-in (CLAUDE.md rule 16). The rally deck's drawing moved into the nominate
 * route (`RallyCard`), which asks the server for stored cards; the prototype shows none.
 */
export function useShareCardDeck(..._args: unknown[]): { get: (slideId: string, theme?: "light" | "dark") => { src: string | null; loading: boolean } } {
  return { get: () => ({ src: null, loading: false }) };
}
