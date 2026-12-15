import { useRef, useState, type ComponentRef } from 'react';
import type { GestureResponderEvent, ScrollView } from 'react-native';
import type { Block } from '../domain/types.ts';
import type { EditorStart } from './Editor.tsx';

type Drag = { id: string; before: string | null; delta: number };

// Row heights vary with text size and free time. Compare against measured midpoints
// in scroll content coordinates, including any scrolling during a drag.
export function useReorder(blocks: Block[], open: (edit: EditorStart) => void) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const centers = useRef(new Map<string, number>());
  const offsetRef = useRef(0);
  const heightRef = useRef(0);
  const gesture = useRef<{ y: number; origin: number; before?: string | null } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  function stop() {
    gesture.current = null;
    setDrag(null);
  }
  function grip(block: Block) {
    const positions = () => open({ kind: 'positions', block });
    return {
      onAccessibilityTap: positions,
      onStartShouldSetResponder: () => true,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (e: GestureResponderEvent) => {
        gesture.current = { y: e.nativeEvent.pageY, origin: offsetRef.current };
        setDrag({ id: block.id, delta: 0, before: null });
      },
      onResponderMove: (e: GestureResponderEvent) => {
        const active = gesture.current;
        const center = centers.current.get(block.id);
        if (!active || center === undefined) return;
        const delta = e.nativeEvent.pageY - active.y + offsetRef.current - active.origin;
        if (active.before === undefined && Math.abs(delta) < 5) return;
        const y = center + delta;
        const before = blocks.find((b) => b.id !== block.id && y < (centers.current.get(b.id) ?? -1))?.id ?? null;
        active.before = before;
        setDrag({ id: block.id, delta, before });
        const edge = y - offsetRef.current;
        const step = edge < 32 ? -12 : edge > heightRef.current - 32 ? 12 : 0;
        if (step) scroll.current?.scrollTo({ y: Math.max(0, offsetRef.current + step), animated: false });
      },
      onResponderRelease: () => {
        const active = gesture.current;
        stop();
        if (!active) return;
        if (active.before === undefined) return positions();
        const next = blocks[blocks.indexOf(block) + 1]?.id ?? null;
        if (active.before !== next) open({ kind: 'drop', block, before: active.before });
      },
      onResponderTerminate: stop,
    };
  }
  return { scroll, centers, offsetRef, heightRef, drag, grip };
}
