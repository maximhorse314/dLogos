import { FIELD_NODE_KEYS, NODE_COLORS, type FieldNodeKey } from "../../links/_components/field/nodeColors";

/**
 * The discourse market's orb field on /about-us, as pure geometry and timing so
 * it can be tested. The engine is /links' (`links/_components/field`); the
 * cluster is the vision page's (`prototypes/vision-2/components/fieldEngine.ts`
 * `nodes()`): five orbs on a slowly breathing, slowly turning ellipse.
 */

/** How long each role's caption holds before the next, while nobody is choosing. */
export const ROTATE_MS = 4200;
/** After a reader chooses a role, the captions hold still this long. */
export const PICK_PAUSE_MS = 9000;
/**
 * The cluster's size against the field. The field runs 16% past its box on each side (1.32 times the
 * box), so this keeps the cluster at about 0.22 of the box and its widest swing inside the canvas's
 * unfaded middle.
 */
export const CLUSTER_SCALE = 0.17;

/** Where orb `i` of `n` sits at time `t` (seconds) in a W x H box: the vision page's cluster, centred. */
export function clusterPlace(i: number, t: number, W: number, H: number, n = FIELD_NODE_KEYS.length): { x: number; y: number } {
  const base = Math.min(W, H) * CLUSTER_SCALE;
  const R = base * (1 + 0.13 * Math.sin(t * 0.27) + 0.07 * Math.sin(t * 0.13));
  const phi = t * 0.05;
  const spin = t * 0.17 + 0.45 * Math.sin(t * 0.11);
  const a = spin + ((i + 0.5) / n) * Math.PI * 2;
  const ex = Math.cos(a) * R * 1.2;
  const ey = Math.sin(a) * R * 0.74;
  return {
    x: W / 2 + ex * Math.cos(phi) - ey * Math.sin(phi),
    y: H / 2 + ex * Math.sin(phi) + ey * Math.cos(phi),
  };
}

/** The farthest any orb's centre can be from the box's centre, as a share of the box's shorter side. */
export function clusterReach(): number {
  // R peaks at base * 1.2; the ellipse's long axis is 1.2 R, whatever way it has turned.
  return CLUSTER_SCALE * 1.2 * 1.2;
}

export function nodeIndex(node: FieldNodeKey): number {
  return FIELD_NODE_KEYS.indexOf(node);
}

/** A node's colour as CSS. */
export function nodeColor(node: FieldNodeKey): string {
  const [r, g, b] = NODE_COLORS[node];
  return `rgb(${r}, ${g}, ${b})`;
}

/** The index in `roles` of the role an orb stands for, or -1. */
export function roleForNode<T extends { node: FieldNodeKey }>(roles: readonly T[], i: number): number {
  return roles.findIndex((role) => nodeIndex(role.node) === i);
}
