/** @jest-environment node */
import { IDS } from "@/mocks/demo/fixtures/ids";
import { describeContracts, type RouteCase } from "@/app/api/__tests__/contract/battery";

/** Maya's profile carries her Supabase user, so the money routes' ownership check resolves her. */
const seed: RouteCase["seed"] = (table) => {
  const maya = table("profiles").find((p) => p.id === IDS.voterMaya);
  if (maya) maya.supabase_user_id = IDS.voterMaya;
};
const PLEDGE = "00000000-0000-4000-8000-0000000000d1";

const pledge = (url: string, extra?: RouteCase["extra"]): RouteCase => ({ url, params: { id: PLEDGE }, seed, extra });
const podcast = (url: string, query?: string): RouteCase => ({ url, seed, query });

describeContracts("the frozen pledge system's routes (moved verbatim)", [
  pledge("/api/v2/pledges/[id]/retry"),
  pledge("/api/v2/pledges/[id]/update-card"),
  podcast("/api/v2/podcasts/[id]/boost-history", "?x_handle=id_aa_carmack"),
  podcast("/api/v2/podcasts/[id]/boost-summary", "?x_handle=id_aa_carmack"),
  podcast("/api/v2/podcasts/[id]/pledge-leaderboard", "?x_handle=id_aa_carmack"),
]);
