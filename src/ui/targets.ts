import type { Destination } from '../domain/placement.ts';

export type Bounds = { y: number; height: number };
const middle = (box: Bounds) => box.y + box.height / 2;

/** Freeze the hit areas before moving any rows. A neighbour's near half also targets its adjacent gap. */
export function hitTest(choices: Destination[], bounds: Map<string, Bounds>, source: Bounds, top: number, bottom: number) {
  const zones = choices.map((d, i) => {
    const prev = d.after ? bounds.get(d.after) : undefined;
    const next = d.before ? bounds.get(d.before) : undefined;
    const start = prev ? prev.y + prev.height : top;
    const end = next?.y ?? bottom;
    const split = (start + end) / 2;
    return {
      key: d.key,
      low: d.edge === 'end' ? split : prev ? middle(prev) : -Infinity,
      high: choices[i + 1]?.edge === 'end' ? split : next ? middle(next) : Infinity,
    };
  });
  return (y: number) => {
    if (y >= source.y && y < source.y + source.height) return;
    return zones.find((z) => y >= z.low && y < z.high)?.key;
  };
}

export function edgeSpeed(y: number, height: number) {
  const distance = Math.min(y, height - y);
  if (distance >= 56) return 0;
  return (y < height / 2 ? -1 : 1) * 0.76 * (1 - Math.max(0, distance) / 56) ** 2;
}
