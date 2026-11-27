import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { AppLayout } from "@/components/ui/layouts/AppLayout";
import NotificationsPage from "@/components/notifications/NotificationsPage";

export default function NotificationsRoute() {
  const router = useRouter();
  const { userInfo, isLoaded } = useAuthState();
  const isDeepLoggedIn = Boolean(userInfo?.supabase_user_id);

  useEffect(() => {
    if (isLoaded && !isDeepLoggedIn) {
      void router.replace("/");
    }
  }, [isLoaded, isDeepLoggedIn, router]);

  return (
    <AppLayout>
      <Head>
        <title>Notifications · dLogos</title>
      </Head>
      {isDeepLoggedIn ? <NotificationsPage /> : null}
    </AppLayout>
  );
}
