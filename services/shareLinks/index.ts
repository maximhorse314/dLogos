/**
 * Short links and shares: the `/d/<alias>` aliases (`url_aliases`), the one link a page is shared
 * with, the Admin Hub's link editing, and the durable record of a guest share
 * (`nomination_shares`). Design: docs/features/short-links/architecture.md.
 */
export { entityKey, entityWhere, findAlias, findNominationShareAlias, findSharedAlias, findSharedAliases, sharedAliasQuery, type AliasEntity, type AliasKeys } from "./aliases";
export { checkHubAlias, createHubAlias, listHubLinks, removeHubAlias, setHubAliasDisabled } from "./hubLinks";
export { getShareLinks } from "./shareLinks";
export { recordShare, type RecordShareInput, type RecordedShare } from "./shares";
