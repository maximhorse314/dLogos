import type { Poll } from "@/services/polls";

/**
 * The poll as a graphic, for the share dialog's preview — a copy of
 * `components/polls/PollShareCard.tsx` (migration §2c), unchanged.
 *
 * Its colours are FIXED rather than token-driven, for two reasons: the modal
 * portals to document.body and so renders outside the page's `.root`, where
 * every var() lookup would resolve to nothing (g106); and a share card is
 * artwork, which should look the same whatever theme the sharer is in.
 *
 * 1.91:1 is the OG ratio the modal's preview slot expects, so what a sharer
 * sees here is the shape a link unfurls to.
 */

const PAPER = "#fbf6f0";
const INK = "#251633";
const MUTED = "#6e6577";
const HAIRLINE = "rgba(37, 22, 51, 0.10)";
const VIOLET = "#826bff";

/** Long questions need to step down or they overflow the card. */
function questionSize(question: string): number {
  if (question.length <= 48) return 34;
  if (question.length <= 84) return 28;
  return 22;
}

export function PollShareCard({ poll }: { poll: Poll }) {
  const subject = poll.subject;
  const room = subject?.type === "nomination" ? subject.podcastName : undefined;
  const votes = `${poll.votesCount.toLocaleString("en-US")} ${poll.votesCount === 1 ? "vote" : "votes"}`;

  return (
    <div
      style={{
        aspectRatio: "1.91 / 1",
        width: "100%",
        background: PAPER,
        color: INK,
        fontFamily: "var(--font-author, Georgia, serif)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "26px 30px",
        boxSizing: "border-box",
      }}
      data-poll-share-card
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: VIOLET,
          }}
        >
          Poll
        </span>
        {subject && (
          <span
            style={{
              fontSize: 12.5,
              color: MUTED,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0,
            }}
          >
            {subject.name}
            {room ? ` · ${room}` : ""}
          </span>
        )}
      </div>

      <div
        style={{
          fontSize: questionSize(poll.question),
          lineHeight: 1.18,
          letterSpacing: "-0.02em",
          fontWeight: 400,
          // Four lines is what fits at the smallest step; beyond that the card
          // would push its own footer off rather than truncating.
          display: "-webkit-box",
          WebkitLineClamp: 4,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {poll.question}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", gap: 6, minWidth: 0, overflow: "hidden" }}>
          {poll.options.slice(0, 3).map((o) => (
            <span
              key={o.id}
              style={{
                fontSize: 11.5,
                color: MUTED,
                border: `1px solid ${HAIRLINE}`,
                borderRadius: 999,
                padding: "4px 10px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: 168,
              }}
            >
              {o.label}
            </span>
          ))}
        </div>
        <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>
          {votes} · dlogos.xyz
        </span>
      </div>
    </div>
  );
}
