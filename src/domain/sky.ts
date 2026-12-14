import type { Minutes } from './time.ts';

/**
 * Sky colour through the day. Brightness peaks at midday and falls away on both sides.
 * The two darks differ on purpose: mornings start in cool pre-dawn navy, evenings end
 * in violet night.
 */
const SKY: readonly (readonly [Minutes, string])[] = [
  [360, '#1C2544'],
  [400, '#33406A'],
  [435, '#7C7A9E'],
  [465, '#D9A79A'],
  [500, '#F4CDB0'],
  [570, '#FAE6CF'],
  [660, '#FFF6E8'],
  [720, '#FFFCF5'],
  [800, '#FFF7EA'],
  [930, '#FBEBD5'],
  [1020, '#F6D6BC'],
  [1080, '#EDB7A6'],
  [1140, '#C08FB0'],
  [1200, '#7D67A3'],
  [1270, '#463A7A'],
  [1340, '#28204A'],
  [1380, '#1B1533'],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Blend two #rrggbb colours; t=0 gives a, t=1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const [ca, cb] = [rgb(a), rgb(b)];
  return (
    '#' +
    ca
      .map((v, i) =>
        Math.round(v + (cb[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Sky colour at a time of day, interpolated between the stops above. */
export function skyAt(m: Minutes): string {
  if (m <= SKY[0][0]) return SKY[0][1];
  for (let i = 1; i < SKY.length; i++) {
    const [m1, c1] = SKY[i];
    if (m <= m1) {
      const [m0, c0] = SKY[i - 1];
      return mix(c0, c1, (m - m0) / (m1 - m0));
    }
  }
  return SKY[SKY.length - 1][1];
}

/** True when text on this background should be light. Rough perceived lightness. */
export function isDark(hex: string): boolean {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
}

/** A gradient stop: a y position (px) and its colour. Sorted by y. */
export type Stop = { y: number; color: string };

/** The gradient's colour at a y position, for choosing header text colour. */
export function colorAtY(stops: Stop[], y: number): string {
  if (!stops.length) return skyAt(720);
  if (y <= stops[0].y) return stops[0].color;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    if (y <= b.y) return mix(a.color, b.color, b.y === a.y ? 1 : (y - a.y) / (b.y - a.y));
  }
  return stops[stops.length - 1].color;
}
