import {
  SHARE_SECTION_SURFACE,
  SHARE_SECTION_TITLE,
  shareSectionTarget,
  shareSectionText,
  shareSectionUrl,
  type ShareSubject,
} from "@/lib/share/pageShareLogic";
import { SectionShell } from "../../primitives/SectionShell";
import { SECTION_CONTAINER, SECTION_FRAME } from "../../primitives/SectionFrame";
import { ShareButtonGrid } from "./ShareButtons";
import { PageShareCards } from "./PageShareCards";

/**
 * "Share this podcast" / "Share this speaker" — the server copy of
 * `PageShareSection`, shared by the podcast page and the speaker profile: the
 * same pure half (`pageShareLogic`: URL, message, share target, surface), the
 * platform grid (`ShareButtonGrid`), and the page's stored share images as an
 * island (`PageShareCards`, the one share carousel).
 */
export function PageShareSection({
  subject,
  origin,
  title,
  subtitle,
}: {
  subject: ShareSubject;
  origin: string;
  title?: string;
  subtitle?: string;
}) {
  return (
    <SectionShell
      title={title?.trim() || SHARE_SECTION_TITLE[subject.kind]}
      subtitle={subtitle || undefined}
      stuckTitle="default"
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <div data-share-section={subject.kind} className="flex flex-col md:flex-row md:items-center gap-6 md:gap-12 pt-2">
        <div className="w-full md:max-w-[420px] md:flex-shrink-0">
          <PageShareCards subject={subject} origin={origin} />
        </div>
        <div className="flex-1 flex justify-center">
          <ShareButtonGrid
            spec={{
              url: shareSectionUrl(subject, origin),
              text: shareSectionText(subject),
              target: shareSectionTarget(subject),
              surface: SHARE_SECTION_SURFACE[subject.kind],
            }}
          />
        </div>
      </div>
    </SectionShell>
  );
}
