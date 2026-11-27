/**
 * WEB PEOPLE SEARCH: find people on the web (an LLM with web search, capped and cached), and mint
 * a dLogos page from a pick. The GET typeahead (`/api/v2/search/web-people`), the nominate flow's
 * actions, the product API and Spin's research call these.
 */
export { searchWebPeople, webPeopleSearchEnabled, callerDailyCap } from "./search";
export { mintPersonByName, mintPersonFromPick, pickPersonForVote, selectPerson, type MintByName, type PickedPerson } from "./mint";
export { normalizeQuery } from "./cache";
export { callerHash, isAppOrigin } from "./log";
export type { WebPeopleSearchResult, CachedWebPerson, CreateFromWebData, WebSearchProvider, WebSearchSurface } from "./types";
