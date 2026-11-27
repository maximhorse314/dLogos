import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { HOME_REDIRECT_SCRIPT } from "@/utils/authHint";
import { Landing } from "./_components/landing/Landing";

export const metadata: Metadata = pageMetadata(PAGE_SEO.home);

/** `/`: the landing, the same page for everyone, built at deploy. Its first node sends a visitor the
 *  hint says is signed in to `/home` before the landing renders (`HOME_REDIRECT_SCRIPT`). */
export default function HomePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: HOME_REDIRECT_SCRIPT }} />
      <Landing />
    </>
  );
}
