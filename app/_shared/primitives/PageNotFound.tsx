import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SiteLink } from "./SiteLink";
import { StatusMessage } from "./StatusMessage";

/** Every `not-found.tsx` body; a route passes its own copy (docs/playbooks/page.md §12). */
export function PageNotFound({
  title = "Page not found",
  body = "Sorry, we couldn’t find the page you’re looking for.",
  href = "/",
  label = "Go back home",
}: {
  title?: string;
  body?: string;
  href?: string;
  label?: string;
}) {
  return (
    <StatusMessage
      eyebrow="404"
      title={title}
      body={body}
      action={
        <SiteLink href={href} className={buttonVariants()}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          {label}
        </SiteLink>
      }
    />
  );
}
