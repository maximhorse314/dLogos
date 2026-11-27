/**
 * The discourse market's five participants and their colours, the one source
 * for /links (roster.ts) and the market section on /about-us. The order and
 * colours are the vision page's (`prototypes/vision-2/components/fieldLogic.ts`):
 * speaker gold, show violet, fans teal, beneficiary blue, sponsor coral.
 */

export type RGB = readonly [number, number, number];

export type FieldNodeKey = "speaker" | "show" | "fans" | "beneficiary" | "sponsor";

export const FIELD_NODE_KEYS: readonly FieldNodeKey[] = ["speaker", "show", "fans", "beneficiary", "sponsor"];

export const NODE_COLORS: Readonly<Record<FieldNodeKey, RGB>> = {
  speaker: [255, 204, 95],
  show: [130, 107, 255],
  fans: [94, 234, 212],
  beneficiary: [71, 160, 255],
  sponsor: [255, 138, 107],
};
