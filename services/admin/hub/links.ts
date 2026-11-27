import type { Db } from "@/db/client";
import type { HubEntityRef } from "@/schemas/adminHub";
import { checkHubAlias, createHubAlias, listHubLinks, removeHubAlias, setHubAliasDisabled } from "@/services/shareLinks";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";

/**
 * The hub's Links panel: a page's short links, listed, checked, created, turned off and on, and
 * removed by a dLogos admin or a manager of the page's show. The grant is checked here; the rows
 * are `services/shareLinks`'. A new link is credited to the verified caller.
 */
type PageTarget = { ref: HubEntityRef; actor: HubActor };

const access = (db: Db, { ref, actor }: PageTarget) => requireHubRole(db, { actor, podcastId: managedPodcastId(ref) });

export async function hubLinks(db: Db, input: PageTarget) {
  await access(db, input);
  return listHubLinks(db, { ref: input.ref });
}

export async function hubCheckAlias(db: Db, input: PageTarget & { alias: string }) {
  await access(db, input);
  return checkHubAlias(db, { alias: input.alias });
}

export async function hubCreateAlias(db: Db, input: PageTarget & { alias: string }) {
  await access(db, input);
  return createHubAlias(db, { ref: input.ref, alias: input.alias, createdBy: input.actor.userId ?? null });
}

export async function hubSetAliasDisabled(db: Db, input: PageTarget & { alias: string; disabled: boolean }) {
  await access(db, input);
  return setHubAliasDisabled(db, { ref: input.ref, alias: input.alias, disabled: input.disabled });
}

export async function hubRemoveAlias(db: Db, input: PageTarget & { alias: string }) {
  await access(db, input);
  return removeHubAlias(db, { ref: input.ref, alias: input.alias });
}
