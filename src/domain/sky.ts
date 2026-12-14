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

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio for two opaque sRGB colours. */
export function contrast(a: string, b: string): number {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** White has more contrast than black below this luminance. */
export const isDark = (hex: string) => luminance(hex) < Math.sqrt(0.05 * 1.05) - 0.05;

export function skyText(background: string, ink: string, light: string): string {
  const dark = isDark(background);
  const preferred = dark ? light : ink;
  return contrast(preferred, background) >= 4.5 ? preferred : dark ? '#FFFFFF' : '#000000';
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

/**
 * A row can move without resizing (e.g. opening Earlier on web). Accumulate measured
 * heights in the current order so a previous layout's y coordinates never leak in.
 */
export function skyGradient(
  items: readonly { key: string; at?: Minutes }[],
  heights: ReadonlyMap<string, number>,
  { top, gap, height, fallback }: { top: number; gap: number; height: number; fallback: Minutes },
) {
  const stops: Stop[] = [];
  let y = top;
  for (const { key, at } of items) {
    const h = heights.get(key);
    if (h === undefined) break;
    const centre = y + h / 2;
    if (at !== undefined && h > 0) {
      if (!stops.length && centre > 0) stops.push({ y: 0, color: skyAt(at - 60) });
      stops.push({ y: centre, color: skyAt(at) });
    }
    y += h + gap;
  }
  if (!stops.length) stops.push({ y: 0, color: skyAt(fallback) });
  const inside = stops.filter((s) => s.y > 0 && s.y < height);
  const colors: [string, string, ...string[]] = [colorAtY(stops, 0), colorAtY(stops, height)];
  const locations: [number, number, ...number[]] = [0, 1];
  colors.splice(1, 0, ...inside.map((s) => s.color));
  locations.splice(1, 0, ...inside.map((s) => s.y / height));
  return { colors, locations, stops };
}
