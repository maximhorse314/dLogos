import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { previewRoutesEnabled } from "../_lib/gate";
import { buildSpeakerJsonLd } from "../_lib/jsonld";
import { buildPageModel } from "../_lib/model";
import { isSpeakerKey, speakerEntry } from "../_lib/registry";
import { Hero } from "../_components/Hero";
import { SpeakerNav } from "../_components/SpeakerNav";
import { SectionSlots } from "../_components/sections/Slots";
import s from "../_components/endgame.module.css";

// Allowed to block: a noindex prototype that 404s an unknown speaker before rendering; not frame-first by design.
export const instant = false;

/**
 * SPEAKER ENDGAME PROTOTYPE (spec: docs/archive/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md).
 * The endgame of the speaker page, for investor demos: the real external record (sourced) and a
 * mock dLogos layer, covered by one Prototype mark. Preview-gated (a real 404 on dlogos.xyz) and
 * noindex. The hero renders at once; each section streams behind a skeleton shaped like it, staged
 * by ?stream=off|normal|slow. The gate is a lookup in code, so an unknown key is a real HTTP 404
 * and the route needs no loading.tsx (gotcha g240).
 */

type RouteProps = {
  params: Promise<{ speaker: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { speaker } = await params;
  if (!previewRoutesEnabled() || !isSpeakerKey(speaker)) return { title: "Not found" };
  const { identity } = speakerEntry(speaker).research;
  return pageMetadata({
    title: `${identity.name}: conversations, causes and fan demand | dLogos`,
    // The role goes last: the schema does not require it to end in a full stop, and here that is harmless.
    description: `Recent conversations, the latest briefing, where fans want ${identity.firstName} next, and the causes ${identity.firstName} backs. ${identity.role}`,
    url: `${SITE_URL}/prototypes/speakers/${speaker}`,
    image: identity.portraitUrl,
    robots: "noindex, nofollow",
  });
}

export default async function SpeakerEndgamePage({ params, searchParams }: RouteProps) {
  if (!previewRoutesEnabled()) notFound();
  const [{ speaker }, query] = await Promise.all([params, searchParams]);
  if (!isSpeakerKey(speaker)) notFound();
  const model = buildPageModel(speaker, query);
  return (
    <main className={s.root} data-speaker={speaker}>
      <HexagonGradientDefs />
      <JsonLd graph={buildSpeakerJsonLd(model.research, `${SITE_URL}${model.pagePath}`)} />
      <Hero model={model} />
      <SpeakerNav />
      <SectionSlots model={model} />
    </main>
  );
}
