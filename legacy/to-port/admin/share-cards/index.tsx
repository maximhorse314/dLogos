import AdminProtectedPage from "@/components/auth/AdminProtectedPage";
import { ShareCardsCatalog } from "@/legacy/to-port/components/admin/shareCards/ShareCardsCatalog";
import type { GetServerSideProps } from "next";
import { initialAuthSignalFromCookieHeader } from "@/utils/authCookie";

export default function Page() {
  return (
    <AdminProtectedPage>
      <ShareCardsCatalog />
    </AdminProtectedPage>
  );
}

/** The first-paint auth hint (`_app`'s `initialAuthSignal`), read per request. */
export const getServerSideProps: GetServerSideProps = async ({ req }) => ({
  props: { initialAuthSignal: initialAuthSignalFromCookieHeader(req.headers.cookie) },
});
