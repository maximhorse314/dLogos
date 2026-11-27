import React, { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { AdminHubButton } from "@/components/admin/hub/AdminHubButton";
import { useAdminHub } from "@/components/admin/hub/useAdminHub";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { createMockHubSearchSource } from "@/components/admin/hub/data/mockSearch";
import { createLiveHubDataSource } from "@/components/admin/hub/data/live";
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import { HubAdminSection } from "@/components/admin/HubAdminSection";
import { HubEntityMark } from "@/components/admin/hub/HubEntityMark";
import { useAuthState } from "@/hooks/useAuthState";
import type { HubEntityKind } from "@/components/admin/hub/types";

/** `.preview` only renames the route (g53); 404 unless previews are on. */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

const KINDS: HubEntityKind[] = ["podcast", "speaker", "nomination"];

/**
 * DEVELOPMENT-ONLY. The hub now ships on its real surfaces — the three live
 * pages mount it beside their pencil (`AdminHubMount`) and `/admin` → Hub reaches
 * any entity through a search — so nothing depends on this route any more and
 * nobody should be sent here to use the hub.
 *
 * It stays because it is the only place the AUTHORED FIXTURES render: the mock
 * source is the one way to see a section against known data (an empty board, a
 * muted milestone, a card with no uploads) without arranging that data in a
 * database first. It is also `.preview` + `NEXT_PUBLIC_PREVIEW_ROUTES`-guarded,
 * so it 404s in production (g53 — the extension alone only renames the route).
 * Delete it when the fixtures stop earning their keep.
 *
 * Review surface: the mock entities by default, and the REAL sources under
 * `?source=live`. Lives inside AppLayout on purpose (QueryClientProvider,
 * toasters, theme, g149).
 *
 * TWO THINGS ABOUT LIVE MODE:
 *
 * It reads whatever database this deploy points at, which in dev and on a preview
 * is STAGING, so the chip says so rather than leaving a reviewer to guess whether
 * the numbers are real.
 *
 * The three fixture entities are NOT offered there. Their ids are production rows;
 * against staging they address pages that do not exist, and a hub full of 404s
 * would read as a broken hub. Live mode picks a real page through the search
 * instead.
 *
 * The mode is read AFTER mount, never during render: this page is prerendered, so
 * a query-derived first paint would not match the server's (g116).
 */
export default function AdminHubPrototypePage() {
  const [kind, setKind] = useState<HubEntityKind>("nomination");
  const [live, setLive] = useState(false);
  const hub = useAdminHub();
  const { userInfo } = useAuthState();

  useEffect(() => {
    setLive(new URLSearchParams(window.location.search).get("source") === "live");
  }, []);

  const source = useMemo(
    () =>
      live
        ? createLiveHubDataSource({ sourceLabel: "Live (staging)", announce: (m) => toast(m) })
        : createMockHubDataSource({
            fixtures: HUB_FIXTURES,
            adminEmail: userInfo?.email ?? "admin@dlogos.xyz",
            announce: (m) => toast(m),
          }),
    [live, userInfo?.email],
  );
  const searchSource = useMemo(
    () => (live ? createLiveHubSearchSource() : createMockHubSearchSource(HUB_FIXTURES)),
    [live],
  );
  const entity = fixtureFor(kind).entity;

  return (
    <>
      <Head>
        <title>Admin Hub prototype | dLogos</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <div className={e.root} style={{ minHeight: "100vh", padding: "32px 24px" }}>
        <div className={e.container} style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div className={e.sectionHeadRow}>
            <h1 className={e.sectionTitle}>Admin Hub prototype</h1>
            <div className={e.sortSeg} role="tablist" aria-label="Data source">
              <a
                className={`${e.sortSegBtn} ${live ? "" : e.sortSegOn}`}
                role="tab"
                aria-selected={!live}
                href="/prototypes/admin-hub"
              >
                Mock
              </a>
              <a
                className={`${e.sortSegBtn} ${live ? e.sortSegOn : ""}`}
                role="tab"
                aria-selected={live}
                href="/prototypes/admin-hub?source=live"
              >
                Live
              </a>
            </div>
          </div>

          {live ? (
            <p className={e.empty} data-testid="live-note">
              Live mode reads the database this deploy points at, which is staging. Search a real page
              below to open its hub. Milestones and posting arrive with the next release.
            </p>
          ) : (
            <>
              <div className={e.sectionHeadRow}>
                <div className={e.sortSeg} role="tablist" aria-label="Fixture">
                  {KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={kind === k}
                      className={`${e.sortSegBtn} ${kind === k ? e.sortSegOn : ""}`}
                      onClick={() => setKind(k)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              {/* A stand-in for the page's section nav: the button as it will sit beside star + share. */}
              <div
                className={e.card}
                style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px" }}
                data-testid="fake-nav"
              >
                <HubEntityMark entity={entity} />
                <strong style={{ flex: 1, minWidth: 0 }}>{entity.name}</strong>
                <AdminHubButton onClick={() => hub.openHub()} />
              </div>

              <AdminHubModal
                entity={entity}
                source={source}
                open={hub.open}
                section={hub.section}
                onClose={hub.closeHub}
                onSectionChange={hub.setSection}
              />
            </>
          )}

          <div className={e.sectionHeadRow}>
            <h2 className={e.sectionTitle}>Admin, Hub tab ({live ? "live search" : "mock search"})</h2>
          </div>
          <HubAdminSection dataSource={source} searchSource={searchSource} />
        </div>
      </div>
    </>
  );
}
