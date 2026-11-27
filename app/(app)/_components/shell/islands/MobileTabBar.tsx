"use client";

import { Suspense, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Compass, Search, Swords, type LucideIcon } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { useLiveUnread } from "./liveUnread";
import s from "../mobileTabBar.module.css";

const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog), {
  ssr: false,
  loading: () => null,
});
// Search's chunk is fetched the first time the tab opens it, never with the bar.
const SearchOverlayHost = dynamic(() => import("./SearchOverlayHost").then((m) => m.SearchOverlayHost), {
  ssr: false,
  loading: () => null,
});

export type TabId = "discover" | "nominate" | "search" | "notifications";

type Tab = {
  id: TabId;
  label: string;
  icon: LucideIcon;
  /** Null for Search: the tab opens the search sheet instead of a page. */
  href: string | null;
  /** The paths it lights on (each with its subpaths). */
  match: string[];
  /** Signed out, a tap opens sign-in instead. */
  signedIn?: true;
};

/** The phone's tabs, in order. Nominate is Spin, which mounts the bar itself (it is outside the shell). */
const TABS: Tab[] = [
  { id: "discover", label: "Discover", icon: Compass, href: "/explore", match: ["/explore", "/home"] },
  { id: "nominate", label: "Nominate", icon: Swords, href: "/spin", match: ["/spin"] },
  { id: "search", label: "Search", icon: Search, href: null, match: [] },
  { id: "notifications", label: "Notifications", icon: Bell, href: "/notifications", match: ["/notifications"], signedIn: true },
];

const under = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`);

/** The tab for this path, or null (a page no tab owns). */
export function activeTab(pathname: string | null): TabId | null {
  if (pathname === null) return null;
  return TABS.find((tab) => tab.match.some((root) => under(pathname, root)))?.id ?? null;
}

/**
 * The phone's bottom tabs (below md, `mobileTabBar.module.css`). A client island because the active tab
 * follows the path, as `SidebarNav`: the path is unknown while a page with an unbuilt dynamic param
 * prerenders, so the read sits behind a `<Suspense>` whose fallback is the same bar with no tab active.
 * Search opens the site's search (`SearchOverlay`, its phone sheet) from here, and the bar stays over it.
 * The unread badge comes from the viewer (`useViewer`); a signed-out tap on Notifications opens sign-in.
 * `tone="dark"` wears the dark glass whatever the site theme (Spin, always dark). A page outside the
 * shell that knows its own path passes `pathname`: no boundary, so nothing streams behind a swap.
 */
export function MobileTabBar({ tone, pathname }: { tone?: "dark"; pathname?: string } = {}) {
  if (pathname) return <TabBar pathname={pathname} tone={tone} />;
  return (
    <Suspense fallback={<TabBar pathname={null} tone={tone} />}>
      <PathTabBar tone={tone} />
    </Suspense>
  );
}

function PathTabBar({ tone }: { tone?: "dark" }) {
  return <TabBar pathname={usePathname() ?? "/"} tone={tone} />;
}

function TabBar({ pathname, tone }: { pathname: string | null; tone?: "dark" }) {
  const { status, viewer } = useViewer();
  const router = useRouter();
  const [signingIn, setSigningIn] = useState(false);
  const [searching, setSearching] = useState(false);

  // While search is open its tab is the lit one.
  const active = searching ? "search" : activeTab(pathname);
  // A string: a number in a style would not match the server's HTML.
  const style = { "--tab-index": String(Math.max(0, TABS.findIndex((tab) => tab.id === active))) } as CSSProperties;

  return (
    <>
      <nav
        aria-label="Main"
        className={s.bar}
        style={style}
        data-active={active ?? "none"}
        data-tone={tone}
        data-search-open={searching ? "" : undefined}
        data-mobile-tab-bar=""
      >
        <span className={s.pill} aria-hidden="true" />
        {TABS.map((tab) => {
          const content = (
            <>
              <span className={s.icon}>
                <tab.icon aria-hidden="true" />
                {tab.id === "notifications" && viewer?.supabaseUserId && (
                  <UnreadBadge initialCount={viewer.unread} supabaseUserId={viewer.supabaseUserId} />
                )}
              </span>
              <span className={s.label}>{tab.label}</span>
            </>
          );
          if (tab.href === null) {
            return (
              <button
                key={tab.id}
                type="button"
                className={s.tab}
                aria-haspopup="dialog"
                aria-expanded={searching}
                onClick={() => setSearching((open) => !open)}
              >
                {content}
              </button>
            );
          }
          // The inbox is addressed to a deep sign-in: an email-only one is asked to sign in too, not bounced home.
          const needsSignIn =
            tab.signedIn && (status === "out" || (tab.id === "notifications" && status === "in" && !viewer?.supabaseUserId));
          if (needsSignIn) {
            return (
              <button key={tab.id} type="button" className={s.tab} onClick={() => setSigningIn(true)}>
                {content}
              </button>
            );
          }
          return (
            <SiteLink
              key={tab.id}
              href={tab.href}
              className={s.tab}
              aria-current={tab.id === active ? "page" : undefined}
              onClick={() => setSearching(false)}
            >
              {content}
            </SiteLink>
          );
        })}
      </nav>
      {searching && <SearchOverlayHost onClose={() => setSearching(false)} />}
      {signingIn && (
        <SignInDialog
          onClose={() => setSigningIn(false)}
          onSignedIn={() => {
            setSigningIn(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

function UnreadBadge({ initialCount, supabaseUserId }: { initialCount: number; supabaseUserId: string }) {
  const count = useLiveUnread(initialCount, supabaseUserId);
  if (count === 0) return null;
  return (
    <span className={s.badge}>
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}
