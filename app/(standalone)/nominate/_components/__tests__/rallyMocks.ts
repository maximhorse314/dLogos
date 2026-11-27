/*
 * Stubs Rally's controls need in jsdom, for `jest.mock(path, () => jest.requireActual("./rallyMocks").x)`.
 * No imports: a factory requiring this must not load the module it replaces.
 */

/** Catalyst research (Server Actions, polling): the step keeps the server's catalysts, nothing running. */
export const catalystResearchMock = {
  pairCatalystRef: (speaker: { slug?: string | null } | null, show: { id?: string | null } | null) =>
    speaker?.slug && show?.id ? { podcastId: show.id, nominee: speaker.slug } : null,
  useCatalystResearch: () => null,
  useCatalystsAt: (_pair: unknown, _startedAt: unknown, initial: unknown[]) => ({ catalysts: initial, researching: false }),
};

/** Back and the exit navigate; nothing under test follows them. */
export const navigationMock = {
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
};
