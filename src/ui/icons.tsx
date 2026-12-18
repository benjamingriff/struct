import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { ChunkIcon } from '../domain/types.ts';

type P = { color: string; size?: number };

/** Line icons for chunks, matching the Paper designs (18px artboard). */
export function ChunkGlyph({ icon, color, size = 16 }: P & { icon: ChunkIcon }) {
  const stroke = { fill: 'none', stroke: color, strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (icon) {
    case 'run':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Circle cx={11.5} cy={3} r={1.6} {...stroke} />
          <Path d="M5 8.5l3-2.5 3 1.5 1.5 3 2.5.5M8 6l-1 4.5 3 2-1 3.5M7 10.5l-3 4.5" {...stroke} />
        </Svg>
      );
    case 'laptop':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Rect x={2.5} y={3.5} width={13} height={8.5} rx={1.5} {...stroke} />
          <Path d="M1 14.5h16" {...stroke} />
        </Svg>
      );
    case 'mail':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Rect x={2} y={4} width={14} height={10} rx={2} {...stroke} />
          <Path d="M2.5 5l6.5 5 6.5-5" {...stroke} />
        </Svg>
      );
    case 'bowl':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Path d="M2 9h14a7 7 0 0 1-14 0zM6 6c0-1 1-1 1-2s-1-1-1-2M10 6c0-1 1-1 1-2s-1-1-1-2" {...stroke} />
        </Svg>
      );
    case 'paw':
      return (
        <Svg width={size - 2} height={size - 2} viewBox="0 0 18 18">
          <G fill={color}>
            <Ellipse cx={9} cy={12} rx={3.6} ry={3} />
            <Ellipse cx={4} cy={8} rx={1.6} ry={2} />
            <Ellipse cx={14} cy={8} rx={1.6} ry={2} />
            <Ellipse cx={6.8} cy={4.2} rx={1.6} ry={2} />
            <Ellipse cx={11.2} cy={4.2} rx={1.6} ry={2} />
          </G>
        </Svg>
      );
    case 'camera':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Path d="M2 5h3l2-2h4l2 2h3v10H2z" {...stroke} />
          <Circle cx={9} cy={10} r={3} {...stroke} />
        </Svg>
      );
    case 'video':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Path d="M1 5h10v8H1zM11 8l5-3v8l-5-3" {...stroke} />
        </Svg>
      );
    case 'star':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Path d="M9 1l2.4 5 5.6.8-4 4 .9 5.4L9 13.5l-4.9 2.7.9-5.4-4-4L6.6 6z" {...stroke} />
        </Svg>
      );
    case 'pot':
      return (
        <Svg width={size} height={size} viewBox="0 0 18 18">
          <Path d="M2.5 8h13v4a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3zM1 8h1.5M15.5 8H17M6 5.5V4M9 5.5V3M12 5.5V4" {...stroke} strokeWidth={1.6} />
        </Svg>
      );
  }
}

export const Sun = () => (
  <Svg width={18} height={18} viewBox="0 0 18 18">
    <Path
      d="M4 12.5a5 5 0 0 1 10 0M1.5 12.5h15M9 2.5v2.2M3.4 6.4l1.4 1.4M14.6 6.4l-1.4 1.4M5.5 15.5h7"
      fill="none"
      stroke="#C9731F"
      strokeWidth={1.6}
      strokeLinecap="round"
    />
  </Svg>
);

export const Moon = () => (
  <Svg width={16} height={16} viewBox="0 0 16 16">
    <Path d="M13.5 10A6 6 0 0 1 6 2.5a6 6 0 1 0 7.5 7.5z" fill="none" stroke="#5B4FA8" strokeWidth={1.6} strokeLinejoin="round" />
  </Svg>
);

export const Tick = ({ color, size = 11 }: P) => (
  <Svg width={size} height={(size * 9) / 11} viewBox="0 0 12 10">
    <Path d="M1.5 5.2l3 3 6-6.4" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const Chevron = ({ color, dir }: P & { dir: 'left' | 'right' | 'down' | 'up' }) => {
  const d = { left: 'M7.5 2L2 8l5.5 6', right: 'M2.5 2L8 8l-5.5 6', down: 'M2 3.5l6 5.5 6-5.5', up: 'M2 9l6-5.5L14 9' }[dir];
  const horizontal = dir === 'left' || dir === 'right';
  return (
    <Svg width={horizontal ? 10 : 14} height={horizontal ? 16 : 12} viewBox={horizontal ? '0 0 10 16' : '0 0 16 12'}>
      <Path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
};

export const Person = ({ color }: P) => (
  <Svg width={18} height={18} viewBox="0 0 18 18">
    <Circle cx={9} cy={6.5} r={3} fill="none" stroke={color} strokeWidth={1.6} />
    <Path d="M3.5 15.5c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>
);

export const Plus = ({ color }: P) => (
  <Svg width={16} height={16} viewBox="0 0 16 16">
    <Path d="M8 2v12M2 8h12" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

export function Lock({ color, open = false }: P & { open?: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16">
      <Path d={'M3 7h10v7H3zM5 7V5a3 3 0 0 1 6 0' + (open ? '' : 'v2')} stroke={color} strokeWidth={1.4} fill="none" />
    </Svg>
  );
}

/** 24pt line symbols from the settings design: the account, the chunk library, the cloud copy and a row's chevron. */
const symbols = {
  bin: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  undo: 'M9 5l-6 6 6 6M3 11h11q6 0 6 7',
  redo: 'M15 5l6 6-6 6M21 11H10q-6 0-6 7',
  grip: 'M3 7h18M3 12h18M3 17h18',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  library: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  cloud: 'M6 18a5 5 0 0 1-.5-10 7 7 0 0 1 13 2A4 4 0 0 1 18 18z',
  next: 'M9 5l7 7-7 7',
} as const;

export function LineIcon({ name, color, size = 20 }: P & { name: keyof typeof symbols }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={symbols[name]} fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
