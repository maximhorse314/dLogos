import type { UserIdentity } from "@/interfaces/petition";

/** What the page knows about the pair, handed to the flow when it opens.
 *  Plain JSON — it crosses the server→client boundary as a prop. */
export interface FlowContext {
  speaker: UserIdentity;
  podcast: { id: string; name?: string; slug?: string; image_url?: string };
  inviteCode: string | null;
  pledgeReady: boolean;
  /** The nominate-flow URL for each control (`_lib/flowHrefs.ts`, built on the server). */
  flowHrefs: Record<FlowKind, string>;
}

/** Every way the page opens the flow: each a link to its `flowHrefs` entry; the sign form's
 *  vote, a `#hash` or `?engage=` arrival open one through `ActionHost`. */
export type FlowRequest =
  | { kind: "quick" }
  | { kind: "pledge" }
  | { kind: "boost" }
  | { kind: "rally" }
  | { kind: "next-step" }
  | { kind: "voice" }
  | { kind: "record" }
  | { kind: "write" }
  | { kind: "voted" }
  | { kind: "voter-rally"; voterNumber?: number };

export type FlowKind = FlowRequest["kind"];

export const FLOW_KINDS: readonly FlowKind[] = [
  "quick",
  "pledge",
  "boost",
  "rally",
  "next-step",
  "voice",
  "record",
  "write",
  "voted",
  "voter-rally",
];

/** Window event an eager island (the sign form) fires to open the flow. */
export const OPEN_FLOW_EVENT = "dlogos:nominate-open";
