import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadDay, type Planner, type Snapshot } from '../data/days.ts';
import { PlannerError } from '../data/planner.ts';
import { dateKey, localDay, navigateDay, tick, type Preview } from '../domain/day.ts';
import type { Block } from '../domain/types.ts';
import { formatDayTitle } from '../domain/time.ts';
import { useDay } from './useDay.ts';
import { DayScreen } from './DayScreen.tsx';
import { Planning } from './Planning.tsx';
import { Chevron, Lock, Person } from './icons.tsx';
import { claimsSwipe, swipeStep } from './swipe.ts';
import { colors, fonts } from './theme.ts';

type Props = {
  /** The planner to show, or null while the account is still starting so nothing local shows in the meantime. */
  planner: Planner | null;
  /** Bump to reload the visible day, for example after wake and bed change. */
  version: number;
  /** Opens settings from the top-left person button. Omit to disable it. */
  openSettings?: () => void;
};

/** Day and Planning for one planner. Mount one per account so nothing displayed outlives it. */
export function PlannerScreen({ planner, version, openSettings }: Props) {
  const [clock, setClock] = useDay();
  const [planning, setPlanning] = useState(false);
  const [reload, setReload] = useState(0);
  const date = clock.selected ?? clock.today;
  const key = dateKey(date);
  const change = (step: -1 | 0 | 1) => {
    setClock((c) => navigateDay(c, step));
    if (!step) setReload((r) => r + 1);
  };
  return (
    <SelectedDay
      key={JSON.stringify([key, reload, version])}
      planner={planner}
      date={date}
      now={clock.selected ? -1 : clock.minute}
      tomorrow={+localDay(clock.today, 1) === +date}
      planning={planning}
      toggle={() => setPlanning(!planning)}
      navigate={change}
      openSettings={openSettings}
      reload={() => setReload((r) => r + 1)}
    />
  );
}

type SelectedProps = {
  planner: Planner | null;
  date: Date;
  now: number;
  tomorrow: boolean;
  planning: boolean;
  toggle: () => void;
  navigate: (step: -1 | 0 | 1) => void;
  openSettings?: () => void;
  reload: () => void;
};

// Each mount owns exactly one account and date, including pending reads, preview and undo.
function SelectedDay({ planner, date, now, tomorrow, planning, toggle, navigate, openSettings, reload }: SelectedProps) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [history, setHistory] = useState<Block[][]>([]);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const key = dateKey(date);
  useEffect(() => {
    if (planner) void loadDay(planner, key).then(setSnapshot);
  }, [planner, key]);
  const day = snapshot?.day;
  const problem = snapshot?.problem;
  const readOnly = busy || !!problem;
  async function save(blocks: Block[], action: 'edit' | 'tick' | 'undo' = 'edit') {
    if (!planner || !day || readOnly || saving.current || preview) return;
    saving.current = true;
    setBusy(true);
    try {
      const saved = await planner.saveDay({ ...day, blocks });
      setSnapshot({ day: saved });
      if (action === 'edit') setHistory([...history, day.blocks]);
      if (action === 'undo') setHistory(history.slice(0, -1));
      if (action === 'tick') {
        const done = new Map(saved.blocks.map((b) => [b.id, b.done]));
        setHistory(history.map((list) => list.map((b) => ({ ...b, done: done.get(b.id) ?? b.done }))));
      }
    } catch (e) {
      if (e instanceof PlannerError && [401, 403].includes(e.status)) setSnapshot({ day: null, problem: 'Sign in again' });
      else setSnapshot({ day, problem: e instanceof PlannerError && e.status === 409 ? 'Plan changed elsewhere' : 'Save unconfirmed' });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const header = (color: string) => (
    <View style={[s.header, { paddingTop: insets.top + 2 }]} pointerEvents={busy ? 'none' : 'auto'}>
      <View style={s.row}>
        <Pressable
          style={s.action}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          disabled={!openSettings}
          onPress={openSettings}
        >
          <Person color={openSettings ? color : color + '55'} />
        </Pressable>
        <View style={s.mode}>
          <Lock color={planning ? colors.onDarkAccent : color} open={planning} />
          <Text style={[s.label, { color }]}>{planning ? 'Planning' : 'Day'}</Text>
        </View>
        <Pressable style={s.action} accessibilityRole="button" disabled={!!preview || busy} onPress={toggle}>
          <Text style={[s.label, { color: planning ? colors.onDarkAccent : color, opacity: preview ? 0.4 : 1 }]}>
            {planning ? 'Done' : 'Plan'}
          </Text>
        </Pressable>
      </View>
      <View style={s.row}>
        <Pressable
          style={s.arrow}
          disabled={now >= 0}
          accessibilityRole="button"
          accessibilityLabel="Previous day"
          onPress={() => navigate(-1)}
        >
          <Chevron dir="left" color={now >= 0 ? color + '55' : color} />
        </Pressable>
        <Pressable
          style={s.date}
          accessibilityRole="button"
          onPress={() => navigate(0)}
          accessibilityHint={!planning && now >= 0 ? 'Tap for today. Long-press to preview other times.' : 'Return to today'}
          onLongPress={!planning && now >= 0 && day ? () => setPreview(preview ? null : { minute: now, blocks: day.blocks }) : undefined}
        >
          <Text style={[s.title, { color }, width < 380 && { fontSize: 18 }]} numberOfLines={1} adjustsFontSizeToFit>
            {formatDayTitle(date)}
          </Text>
        </Pressable>
        <Pressable style={s.arrow} accessibilityRole="button" accessibilityLabel="Next day" onPress={() => navigate(1)}>
          <Chevron dir="right" color={color} />
        </Pressable>
      </View>
      {problem ? (
        <Pressable accessibilityRole="button" onPress={reload}>
          <Text style={[s.notice, { color }]}>{problem} · Reload</Text>
        </Pressable>
      ) : null}
    </View>
  );
  // Swipes follow the arrows: no earlier than today, and nothing while a save is pending (the header is off
  // then too). Unlike the arrows they also stay off in preview, so a stray swipe can't throw it away.
  const swipe = useDaySwipe((step) => (step > 0 || now < 0) && navigate(step), !busy && !preview);
  const swipeable = (screen: ReactNode) => (
    <View style={s.swipe} {...swipe}>
      {screen}
    </View>
  );
  if (!planner)
    return swipeable(
      <View style={s.empty}>
        {header('#FFFFFF')}
        <Text style={[s.notice, { color: colors.muted }]}>Starting your account…</Text>
      </View>,
    );
  if (!day) return swipeable(<View style={s.empty}>{header('#FFFFFF')}</View>);
  const emptyLabel = tomorrow ? 'Tomorrow is clear' : 'Nothing planned';
  if (planning)
    return (
      <Planning
        chunks={planner.chunks}
        header={header('#FFFFFF')}
        day={day}
        now={now}
        emptyLabel={emptyLabel}
        readOnly={readOnly}
        save={save}
        undo={history.length ? () => save(history[history.length - 1], 'undo') : undefined}
        swipeable={swipeable}
      />
    );
  return swipeable(
    <DayScreen
      header={header('#FFFFFF')}
      plan={{ ...day, date, blocks: preview?.blocks ?? day.blocks }}
      now={preview?.minute ?? now}
      preview={preview}
      setPreview={setPreview}
      emptyLabel={emptyLabel}
      startPlanning={toggle}
      onTick={(id) => {
        if (preview) setPreview({ ...preview, blocks: tick(preview.blocks, id) });
        else void save(tick(day.blocks, id), 'tick');
      }}
      readOnly={readOnly && !preview}
    />,
  );
}

/**
 * Touch handlers for a day's screen: swipe left for the next day, right for the previous. Takes over only a
 * clear sideways move, so taps, vertical scrolls and the reorder grip (which won't give up its touch) keep
 * working; a release that drifted vertically stays put. Keep modals outside the view these are spread on:
 * on iOS a modal's touches reach every React parent's handlers.
 */
function useDaySwipe(navigate: (step: -1 | 1) => void, enabled: boolean) {
  // Handlers are made once so a re-render mid-swipe keeps its gesture; they read the latest props here.
  const latest = useRef({ navigate, enabled });
  useEffect(() => {
    latest.current = { navigate, enabled };
  });
  // The handlers read `latest` only during a touch, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => latest.current.enabled && claimsSwipe(g.dx, g.dy),
      onPanResponderRelease: (_, g) => {
        const step = swipeStep(g.dx, g.dy, g.vx);
        if (step && latest.current.enabled) latest.current.navigate(step);
      },
    }),
  );
  return responder.panHandlers;
}

const s = StyleSheet.create({
  empty: { flex: 1, backgroundColor: '#000' },
  // Browsers keep vertical panning, and sideways moves reach the swipe handlers.
  swipe: { flex: 1, ...(Platform.OS === 'web' ? { touchAction: 'pan-y' } : {}) },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  action: { height: 44, width: 52, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.bold, fontSize: 15 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  date: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, letterSpacing: -0.26 },
  notice: { fontFamily: fonts.semibold, textAlign: 'center', paddingVertical: 8 },
});
