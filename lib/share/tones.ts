import type { ToneType } from "./shareTypes";

/** The share message tones a sharer can pick (the rally step's Customize panel). */
export const TONES: { id: ToneType; label: string; emoji: string }[] = [
  { id: "casual", label: "Casual", emoji: "\u{1F4AC}" },
  { id: "hype", label: "Hype", emoji: "\u{1F525}" },
  { id: "thoughtful", label: "Thoughtful", emoji: "\u{1F914}" },
  { id: "rally", label: "Rally", emoji: "\u{1F3AF}" },
];
