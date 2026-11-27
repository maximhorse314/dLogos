// components/admin/hub/data/fixtures/index.ts
import type { HubEntityKind } from "../../types";
import type { HubFixture } from "./shared";
import { JRE_FIXTURE } from "./jre";
import { SAYLOR_FIXTURE } from "./saylor";
import { SAYLOR_ON_JRE_FIXTURE } from "./saylorOnJre";

export type { HubFixture, HubMetric } from "./shared";
export { FIXTURE_SNAPSHOT_DATE } from "./shared";

export const HUB_FIXTURES: HubFixture[] = [JRE_FIXTURE, SAYLOR_FIXTURE, SAYLOR_ON_JRE_FIXTURE];

export function fixtureFor(kind: HubEntityKind): HubFixture {
  const f = HUB_FIXTURES.find((x) => x.entity.kind === kind);
  if (!f) throw new Error(`No fixture for ${kind}`);
  return f;
}
