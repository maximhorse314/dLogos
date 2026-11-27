import React from "react";
import { SiteFooter } from "@/components/footer/SiteFooter";

/**
 * The site footer for /profiles/[username], mounted once by ProfileLayout so
 * the fan and speaker views cannot end up with different footers.
 *
 * AppLayout suppresses its own footer for this route. That gate is
 * per-pathname and the two views share one route, which is why this sits in
 * ProfileLayout rather than inside either view: hanging it off one of them
 * would leave the other with no footer at all.
 */
export function DelphiProfileFooter() {
  return <SiteFooter />;
}
