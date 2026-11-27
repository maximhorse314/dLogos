/**
 * THE FILES OUTSIDE THE ADMIN HUB ALLOWED TO TOUCH ADMIN CODE, AND WHY (adminOnlyInHub.test.ts).
 *
 * - `exception`: the playbook's one allowed admin behaviour on a page, an admin (or the show's
 *   manager) seeing a hidden page, decided on the server (docs/features/admin-hub/playbook.md).
 * - `flagged`: an admin control or branch still on a page, to port to the Admin Hub (or /admin).
 *   `debt` names its line in docs/features/admin-hub/tech-debt.md, "Admin controls still on pages
 *   (flagged, to port to the hub)". Delete the entry in the PR that ports it.
 *
 * Never add a `flagged` entry for new code: a new admin tool goes in the hub.
 */
export type AdminOutsideHub = {
  file: string;
  kind: "exception" | "flagged";
  /** The tech-debt line (`AP<n>`), for a flagged entry. */
  debt?: string;
  reason: string;
};

export const ADMIN_OUTSIDE_HUB: AdminOutsideHub[] = [
  // The hidden page (allowed).
  {
    file: "app/_shared/lib/hubViewer.ts",
    kind: "exception",
    reason: "the server's admin-or-manager answer for a podcast; the hidden nomination page asks it (AP7, AP8 also call it)",
  },
  {
    file: "app/_shared/lib/viewer/session.ts",
    kind: "exception",
    reason: "the verified viewer's isAdmin, read on the server for the hidden page; its viewAsFan read serves AP3",
  },
  {
    file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/liveModel.ts",
    kind: "exception",
    reason: "may this viewer see the hidden nomination page (the preview action's viewer)",
  },
  {
    file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loadNominationPage.ts",
    kind: "exception",
    reason: "seesHiddenPage: an admin, else a manager of the page's podcast, asked only when the page is hidden",
  },

  // Flagged: the shell's fan-view controls.
  { file: "app/(app)/_components/shell/topbar/AdminMenu.tsx", kind: "flagged", debt: "AP1", reason: "the topbar Admin menu (the /admin dashboard link and View as a fan)" },
  { file: "app/(app)/_components/shell/mobile/MobileViewer.tsx", kind: "flagged", debt: "AP2", reason: "the mobile menu's admin row (View as a fan)" },
  { file: "app/(app)/_components/shell/islands/ViewAsFan.tsx", kind: "flagged", debt: "AP3", reason: "the fan-view banner and enter button in the shell" },
  { file: "app/(app)/_components/shell/viewerSlots.tsx", kind: "flagged", debt: "AP1", reason: "mounts the Admin menu, the mobile admin rows and the fan-view banner on viewer.isAdmin" },
  { file: "app/_shared/lib/viewer/types.ts", kind: "flagged", debt: "AP4", reason: "isAdmin and viewAsFan on the browser's viewer, for AP1-AP3 only" },
  { file: "app/_shared/lib/viewer/actions.ts", kind: "flagged", debt: "AP4", reason: "sends isAdmin and viewAsFan to the browser, for AP1-AP3 only" },
  { file: "app/_shared/islands/viewer/keptViewer.ts", kind: "flagged", debt: "AP4", reason: "keeps the browser's viewer (isAdmin and viewAsFan with it) in the browser tier, for AP1-AP3's instant paint only" },
  { file: "app/_shared/islands/viewer/ViewerProvider.tsx", kind: "flagged", debt: "AP4", reason: "copies the answer's isAdmin and viewAsFan into the browser tier's kept chrome, for AP1-AP3 only" },

  // Flagged: welcome dialogs that skip admins.
  { file: "app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/WelcomeHost.tsx", kind: "flagged", debt: "AP5", reason: "the nomination welcome never opens for an admin" },
  { file: "app/_shared/welcome/PageWelcomeHost.tsx", kind: "flagged", debt: "AP6", reason: "the podcast and speaker welcome never opens for an admin" },

  // Flagged: admin and manager views.
  { file: "app/_shared/share/shareImageActions.ts", kind: "flagged", debt: "AP8", reason: "the hub's share-image Server Actions, outside app/_shared/admin and its guard" },

  // Flagged: the catalyst page (owned by the catalyst work; listed, not ported here).
  { file: "app/(standalone)/c/_components/islands/PrepareCard.tsx", kind: "flagged", debt: "AP9", reason: "an admin makes a catalyst invite from the page (inviteCatalystAction)" },
  { file: "app/(standalone)/c/_lib/render.tsx", kind: "flagged", debt: "AP10", reason: "renders the make-a-card screen, the outreach bar and the champion preview for an admin" },
  { file: "app/(standalone)/c/_lib/viewerHoles.tsx", kind: "flagged", debt: "AP12", reason: "the page's viewer hole hands the viewer's isAdmin to the catalyst render" },
];
