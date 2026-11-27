import type { PodcastEvent } from "@/constants/podcastEvents";

/**
 * An event's "Thursday, October 8, 6 to 9 PM · VibeShack Studios" line: date,
 * then the time and place when they are known. The time never wraps on a phone.
 */
export function EventWhen({ event, placeOnNewLine = false }: { event: PodcastEvent; placeOnNewLine?: boolean }) {
  return (
    <>
      {event.date}
      {event.time && (
        <>
          , <span className="whitespace-nowrap">{event.time}</span>
        </>
      )}
      {event.where && (placeOnNewLine ? <br /> : " · ")}
      {event.where}
    </>
  );
}
