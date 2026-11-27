import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { cn } from "@/utils/utils";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { previewRoutesEnabled } from "./_lib/gate";
import { speakerEntry } from "./_lib/registry";
import { SPEAKER_KEYS } from "./_lib/schema";
import { PrototypeMark } from "./_components/PrototypeMark";
import { SpeakerCard } from "./_components/SpeakerCard";
import s from "./_components/endgame.module.css";

/**
 * SPEAKER ENDGAME PROTOTYPE, the index (spec: docs/archive/superpowers/specs/2026-10-06-speaker-endgame-prototype-design.md §3):
 * the four demo speakers, for picking one in a meeting. Preview-gated (a real 404 on dlogos.xyz) and noindex.
 */
export async function generateMetadata(): Promise<Metadata> {
  if (!previewRoutesEnabled()) return { title: "Not found" };
  return pageMetadata({
    title: "Speaker pages, the endgame | dLogos",
    description:
      "Four speakers on the public record: their recent conversations, the latest briefing, where fans want them next and the causes they back.",
    url: `${SITE_URL}/prototypes/speakers`,
    robots: "noindex, nofollow",
  });
}

export default function SpeakerEndgameIndex() {
  if (!previewRoutesEnabled()) notFound();
  return (
    <main className={s.root}>
      <section className={s.indexHero} aria-labelledby="index-title">
        <div className={s.heroGrid} aria-hidden />
        <div className={s.heroLight} aria-hidden />
        <PrototypeMark />
        <div className={s.container}>
          <h1 id="index-title" className={s.indexTitle}>
            Four speakers.{" "}
            <span className={s.h2Muted}>
              The speaker page as it will be: the public record, read by our research agent, and the fans behind every pairing.
            </span>
          </h1>
          <ul className={s.speakerGrid}>
            {SPEAKER_KEYS.map((key) => (
              <SpeakerCard key={key} speakerKey={key} entry={speakerEntry(key)} />
            ))}
          </ul>
          <p className={cn(s.note, s.indexNote)}>
            Add ?stream=slow to a page to stage its loading for a room, or ?stream=off to show it all at once.
          </p>
        </div>
      </section>
    </main>
  );
}
