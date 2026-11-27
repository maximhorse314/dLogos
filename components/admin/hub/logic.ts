// components/admin/hub/logic.ts
// Pure helpers for the hub. No React, no fetch.

import type { ParsedUrlQuery } from "querystring";
import { HUB_SECTION_IDS, type HubSectionId } from "./types";

/**
 * What to put in the toast when a source rejects.
 *
 * The sources reject with SENTENCES an admin can act on — "Milestone posting
 * arrives with the next release.", "That page could not be identified.", or a
 * route's own `message` off the envelope. Every section used to swallow those for
 * one generic "That did not go through", which makes a not-yet-built feature
 * indistinguishable from a broken one. An empty or non-Error rejection still gets
 * the generic line, because there is nothing honest to show instead.
 *
 * One helper, not one expression per catch: two copies of this rule drift, and
 * the half that keeps swallowing is invisible until someone hits that exact path.
 */
export function hubRejectMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export const POST_MAX = 280;
/** X wraps every URL in t.co, which counts as 23 characters regardless of length. */
export const TCO_LENGTH = 23;
const URL_RE = /https?:\/\/\S+/g;

export function postLength(text: string): number {
  let n = 0;
  let last = 0;
  for (const m of Array.from(text.matchAll(URL_RE))) {
    n += m.index! - last;
    n += TCO_LENGTH;
    last = m.index! + m[0].length;
  }
  n += text.length - last;
  return n;
}

export function sectionFromQuery(query: ParsedUrlQuery | Record<string, unknown>): HubSectionId | null {
  const raw = (query as Record<string, unknown>).hub;
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === "string" && (HUB_SECTION_IDS as readonly string[]).includes(v) ? (v as HubSectionId) : null;
}

export function withHubSection(query: ParsedUrlQuery | Record<string, unknown>, section: HubSectionId | null): Record<string, unknown> {
  const { hub: _hub, ...rest } = query as Record<string, unknown>;
  return section ? { ...rest, hub: section } : rest;
}

/** Ladder position for one rule; written once in the milestones service, which the live hub reads through. */
export { milestoneRuleState } from "@/services/milestones/ladder";
