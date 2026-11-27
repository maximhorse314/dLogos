import type { Metadata } from "next";
import e from "@/app/_shared/styles/explore.module.css";
import s from "./_components/notifications.module.css";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SIGNED_OUT_HOME_SCRIPT } from "@/utils/authHint";
import { InboxView } from "./_components/InboxView";
import { loadNotificationsInbox } from "./_lib/actions";
import { InboxFitLanded, notificationsViewerHoles } from "./_lib/viewerHoles";

/**
 * NOTIFICATIONS — App Router twin of `pages/notifications.tsx`
 * (`components/notifications/NotificationsPage.tsx`), served at
 * `/notifications`. Architecture: docs/routes/account-pages.md.
 *
 * A static shell: the inbox, with its first page, comes from `loadNotificationsInbox` after hydration
 * (one call with the fan's token, one wave; `InboxView`), which sends a visitor without a deep sign-in
 * back to `/`. It stays browser-loaded because the fan's Supabase token, which only the browser holds,
 * is the inbox's proof; the identity cookie is not (docs/playbooks/page.md §6a). One viewer hole, `fit`,
 * streams the skeleton's fit to the fan's inbox in the same response (`_lib/viewerHoles.tsx`). Its first
 * node sends a visitor the hint says is signed out to the landing before the frame paints
 * (`SIGNED_OUT_HOME_SCRIPT`, as `/home`): a full load of `/`, not a soft hop after hydration into a
 * column already laid out (a shift on the landing). The inbox's own check stays for a stale hint.
 */

export const metadata: Metadata = pageMetadata({ title: "Notifications · dLogos", url: `${SITE_URL}/notifications`, robots: "noindex, nofollow" });

export default function NotificationsPage() {
  return (
    <div className={`${e.root} ${s.page}`} data-notifications="">
      <script dangerouslySetInnerHTML={{ __html: SIGNED_OUT_HOME_SCRIPT }} />
      <HexagonGradientDefs />
      <ViewerHoles render={notificationsViewerHoles}>
        {/* The skeleton fit: a <style>, no box. */}
        <ViewerSlot id="fit" pending="none">
          <InboxFitLanded />
        </ViewerSlot>
      </ViewerHoles>
      <div className={s.shell}>
        <InboxView load={loadNotificationsInbox} />
      </div>
      <BrowsePageEffects />
    </div>
  );
}
