/**
 * THE FAN DASHBOARD'S READS (`/home`, docs/routes/home.md): one bundle per region and tier, keyed by the
 * verified viewer (`getHomeBoard`, `getHomeSuggestions`), and the site-wide trending top-up
 * (`getTrendingWithActivity`, cached by the caller). Each part is the owning service's builder.
 */
export { favoritePairs, getHomeBoard } from "./board";
export { getHomeSuggestions } from "./suggestions";
export { getTrendingWithActivity } from "./trending";
export * from "./types";
