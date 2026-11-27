import LandingPage from "@/components/ui/pages/LandingPage";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO } from "@/lib/seo";

export default function ForFans() {
  return (
    <>
      <SEOHead {...PAGE_SEO.forFans} />
      <LandingPage />
    </>
  );
}
