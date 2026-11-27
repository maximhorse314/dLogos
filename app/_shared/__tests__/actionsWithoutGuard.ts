/**
 * THE SERVER ACTIONS WRITTEN BEFORE THE PIPE (actionsUseGuard.test.ts): each still parses, limits,
 * authorizes and captures by hand instead of `guard` + `callService`. Generated 2026-10-16 from the
 * code; it only shrinks. The services sweep converts them feature by feature and deletes each entry
 * (docs/tech-debt.md, "Shrinking allow-lists"). Never add one.
 */
export const ACTIONS_WITHOUT_GUARD: string[] = [
];
