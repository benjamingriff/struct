import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Animated, AppState, Platform, type AccessibilityActionEvent, type GestureResponderEvent, type ScrollView } from 'react-native';
import { destinations, place } from '../domain/placement.ts';
import type { Plan } from '../domain/planner.ts';
import type { Block } from '../domain/types.ts';
import type { Move } from './Editor.tsx';
import { edgeSpeed, hitTest, type Bounds } from './targets.ts';

type Drag = { source?: Block; move?: Move; confirm?: boolean; minHeight: number };
type Touch = {
  x: number;
  y: number;
  finger: number;
  offset: number;
  source?: Block;
  tap?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  frame?: number;
  moved?: boolean;
  grab: number;
  shift: number;
  confirming?: boolean;
  target?: (y: number) => string | undefined;
  key?: string;
  move?: Move;
  minHeight: number;
};

/** A VoiceOver custom action on a row, listed in the Actions rotor by its label. */
export type RowAction = { name: string; label: string; run: () => void };

type Options = {
  day: Plan;
  now: number;
  enabled: boolean;
  gestureRef: RefObject<boolean>;
  setHolding: (value: boolean) => void;
  begin: () => void;
  save: (blocks: Block[]) => void;
};

export function useReorder({ day, now, enabled, gestureRef, setHolding, begin, save }: Options) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const boxes = useRef(new Map<string, Bounds>());
  const edges = useRef({ top: 0, bottom: 0 });
  const viewport = useRef({ top: 0, height: 0, offset: 0, content: 0 });
  const [follow] = useState(() => new Animated.Value(0));
  const touch = useRef<Touch | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  function cancel() {
    const g = touch.current;
    if (!g) return;
    touch.current = null;
    clearTimeout(g.timer);
    if (g.frame !== undefined) cancelAnimationFrame(g.frame);
    if (gestureRef.current) {
      follow.setValue(0);
      gestureRef.current = false;
      setHolding(false);
      setDrag(null);
    }
  }

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancel();
    });
    // Browsers decide to pan on the first touchmove. Keep native scrolling until the hold wins.
    const prevent = (e: TouchEvent) => {
      // A synthetic click after release would land on the newly opened backdrop.
      const g = touch.current;
      if (g && !g.confirming && e.cancelable && (gestureRef.current || e.type === 'touchend')) e.preventDefault();
    };
    if (Platform.OS === 'web') {
      document.addEventListener('touchmove', prevent, { passive: false });
      document.addEventListener('touchend', prevent, { capture: true, passive: false });
    }
    return () => {
      sub.remove();
      if (Platform.OS === 'web') {
        document.removeEventListener('touchmove', prevent);
        document.removeEventListener('touchend', prevent, true);
      }
      cancel();
    };
    // Discard in-flight destinations on a minute, day or permission change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, now, enabled]);

  function hold(g: Touch) {
    if (touch.current !== g) return;
    const { source, minHeight } = g;
    if (source) {
      const b = boxes.current.get(source.id);
      if (!b) return cancel();
      const { top, bottom } = edges.current;
      g.grab = g.y - viewport.current.top + g.offset - b.y;
      g.target = hitTest(destinations(day, source, now), boxes.current, b, top, bottom);
    }
    gestureRef.current = true;
    setHolding(true);
    setDrag({ source, minHeight });
  }

  // The lifted row is also the preview. Ease its travel near a valid slot to leave
  // adjacent times readable. At the scroll edges keep it under the stationary finger.
  function followFinger(g: Touch, box: Bounds) {
    const v = viewport.current;
    const y = g.finger - v.top;
    const delta = y + v.offset - g.grab - box.y;
    const travel = g.move && !edgeSpeed(y, v.height) ? delta / (1 + Math.abs(delta) / 18) : delta;
    const top = Math.max(v.offset, Math.min(box.y + travel, v.offset + v.height - box.height));
    const previous = g.shift;
    g.shift = top - box.y;
    follow.setValue(g.shift);
    return previous - g.shift;
  }

  function update(g: Touch) {
    const { source, target, minHeight } = g;
    if (!source || !target) return;
    const { offset, top } = viewport.current;
    const key = target(g.finger - top + offset);
    const box = boxes.current.get(source.id);
    if (box) followFinger(g, box);
    if (g.key === key) return;
    g.key = key;
    const result = key ? place(day, source, key, now) : null;
    g.move = result && 'blocks' in result ? result : undefined;
    setDrag({ source, move: g.move, minHeight });
  }

  function track(g: Touch) {
    update(g);
    if (g.frame !== undefined || !g.target) return;
    let last = performance.now();
    function step() {
      g.frame = undefined;
      if (touch.current !== g || !gestureRef.current) return;
      const v = viewport.current;
      const speed = edgeSpeed(g.finger - v.top, v.height);
      const time = performance.now();
      const offset = Math.max(0, Math.min(g.minHeight - v.height, v.offset + speed * Math.min(32, time - last)));
      if (offset === v.offset) return;
      last = time;
      v.offset = offset;
      scroll.current?.scrollTo({ y: offset, animated: false });
      update(g);
      g.frame = requestAnimationFrame(step);
    }
    g.frame = requestAnimationFrame(step);
  }

  function finish() {
    const g = touch.current;
    if (!g || g.confirming) return;
    if (!gestureRef.current) {
      cancel();
      g.tap?.();
      return;
    }
    if (g.move?.kind === 'shorten') {
      g.confirming = true;
      follow.setValue(0);
      if (g.frame !== undefined) cancelAnimationFrame(g.frame);
      setDrag({ source: g.source, move: g.move, confirm: true, minHeight: g.minHeight });
      return;
    }
    cancel();
    if (g.move) save(g.move.blocks);
    else if (!g.source) begin();
    else if (!g.moved && g.timer === undefined) g.tap?.();
  }

  function accept() {
    const g = touch.current;
    cancel();
    if (!g?.source || !g.key || !g.move) return;
    const next = place(day, g.source, g.key, now);
    if (next.kind === 'shorten' && next.block.start === g.move.block.start && next.block.end === g.move.block.end) save(next.blocks);
  }

  /** Touch and accessibility handlers for a row. `tap` opens it; `actions` are its VoiceOver alternatives to gestures. */
  function handlers(tap?: () => void, source?: Block, grip = false, actions: RowAction[] = []) {
    if (!enabled) return {};
    // iOS activates through onAccessibilityTap and would list a declared 'activate' as a custom action of that name.
    const declared = [
      ...(tap && Platform.OS !== 'ios' ? [{ name: 'activate' }] : []),
      ...actions.map(({ name, label }) => ({ name, label })),
    ];
    return {
      accessible: !!tap,
      onAccessibilityTap: tap,
      accessibilityActions: declared.length ? declared : undefined,
      onAccessibilityAction: (e: AccessibilityActionEvent) => (actions.find((a) => a.name === e.nativeEvent.actionName)?.run ?? tap)?.(),
      ...(Platform.OS === 'web' && tap
        ? {
            tabIndex: 0 as const,
            onClick: (e: { detail: number }) => {
              if (!e.detail) tap();
            },
            onKeyDown: (e: { key: string }) => {
              if (e.key === 'Enter' || e.key === ' ') tap();
            },
          }
        : {}),
      onStartShouldSetResponder: () => !gestureRef.current,
      onResponderGrant: (e: GestureResponderEvent) => {
        const { pageX: x, pageY: y, touches } = e.nativeEvent;
        if (touches.length > 1 || touch.current) return cancel();
        const v = viewport.current;
        const g: Touch = { x, y, grab: 0, shift: 0, finger: y, offset: v.offset, source, tap, minHeight: v.content };
        touch.current = g;
        if (grip) hold(g);
        else g.timer = setTimeout(() => hold(g), 420);
      },
      onResponderStart: (e: GestureResponderEvent) => {
        if (e.nativeEvent.touches.length > 1) cancel();
      },
      onResponderTerminationRequest: () => !gestureRef.current,
      onResponderTerminate: cancel,
      onResponderMove: (e: GestureResponderEvent) => {
        const g = touch.current;
        if (!g || g.confirming) return;
        const { pageX, pageY } = e.nativeEvent;
        if (!gestureRef.current) {
          if (Math.hypot(pageX - g.x, pageY - g.y) > 8) cancel();
          return;
        }
        if (!g.target) return;
        if (Math.abs(pageY - g.y) < 5 && g.finger === g.y) return;
        g.moved = true;
        g.finger = pageY;
        track(g);
      },
      onResponderRelease: finish,
    };
  }
  return {
    scroll,
    follow,
    drag,
    handlers,
    cancel,
    accept,
    measure: (...args: ['top' | 'bottom', number] | ['block', Bounds, string]) => {
      if (args[0] === 'block') {
        const [, box, id] = args;
        boxes.current.set(id, box);
        const g = touch.current;
        if (g?.source?.id === id && g.moved && !g.confirming) return followFinger(g, box);
      } else edges.current[args[0]] = args[1];
      return 0;
    },
    layout: () => scroll.current?.measureInWindow((_, top, __, height) => Object.assign(viewport.current, { top, height })),
    size: (width: number, height: number) => {
      viewport.current.content = height;
    },
    scrolled: (offset: number) => {
      // During auto-scroll the frame loop owns the offset. Native scroll events can arrive a frame late.
      if (touch.current?.moved) return;
      viewport.current.offset = offset;
      if (touch.current && !gestureRef.current && Math.abs(touch.current.offset - offset) > 3) cancel();
    },
  };
}
