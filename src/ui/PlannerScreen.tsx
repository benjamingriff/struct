import { useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadDay, type Planner, type Snapshot } from '../data/days.ts';
import { PlannerError } from '../data/planner.ts';
import { dateKey, localDay, navigateDay, tick, type DayState, type Preview } from '../domain/day.ts';
import type { Block } from '../domain/types.ts';
import { formatDayTitle } from '../domain/time.ts';
import { useDay } from './useDay.ts';
import { DayScreen } from './DayScreen.tsx';
import { Editor, type EditorStart } from './Editor.tsx';
import { Sheet } from './Sheet.tsx';
import { historyFor, record, type Action, type DayHistory } from '../domain/history.ts';
import { Chevron, LineIcon, Person, Plus } from './icons.tsx';
import { claimsSwipe, swipeStep } from './swipe.ts';
import { colors, fonts } from './theme.ts';
import { LARGEST_STANDARD, useTextSize } from './textSize.ts';

type Props = {
  /** The planner to show, or null while the account is still starting so nothing local shows in the meantime. */
  planner: Planner | null;
  /** Bump to reload the visible day, for example after wake and bed change. */
  version: number;
  /** Opens settings from the top-left person button. Omit to disable it. */
  openSettings?: () => void;
};

const shown = (c: DayState) => +(c.selected ?? c.today);

/** Day and its in-memory histories. Mount one per account so nothing displayed outlives it. */
export function PlannerScreen({ planner, version, openSettings }: Props) {
  const [live, setClock] = useDay();
  const [histories] = useState(() => new Map<string, DayHistory>());
  const [reload, setReload] = useState(0);
  // A new date remounts the day, so when midnight would change the date shown, it waits while a sheet, drag or
  // editing session is open. The day it began on stays shown, frozen at its last minute, until that ends. Without
  // one, the new day shows at once. Tomorrow becoming today keeps its date, so it goes live straight away.
  const [pinned, setPinned] = useState(false);
  const [held, setHeld] = useState(live);
  const waiting = pinned && +live.today !== +held.today && shown(live) !== shown(held);
  if (!waiting && held !== live) setHeld(live);
  const clock = waiting ? held : live;
  const date = clock.selected ?? clock.today;
  const key = dateKey(date);
  // Say the new date after a swipe, an arrow or midnight. The day remounts and VoiceOver reads wherever its focus
  // lands, so the date is queued after that rather than cut off by it.
  const title = formatDayTitle(date);
  const spoken = useRef(title);
  useEffect(() => {
    if (spoken.current !== title) AccessibilityInfo.announceForAccessibilityWithOptions(title, { queue: true });
    spoken.current = title;
  }, [title]);
  const change = (step: -1 | 0 | 1) => {
    // Held past midnight, step from the day on screen. The new today is still the earliest day it can reach.
    if (waiting) setPinned(false);
    setClock((c) => navigateDay(waiting ? { ...c, selected: date } : c, step));
    if (!step) setReload((r) => r + 1);
  };
  return (
    <SelectedDay
      key={JSON.stringify([key, reload, version])}
      planner={planner}
      date={date}
      now={clock.selected ? -1 : clock.minute}
      tomorrow={+localDay(clock.today, 1) === +date}
      histories={histories}
      navigate={change}
      openSettings={openSettings}
      reload={() => setReload((r) => r + 1)}
      pin={setPinned}
    />
  );
}

type SelectedProps = {
  planner: Planner | null;
  date: Date;
  now: number;
  tomorrow: boolean;
  histories: Map<string, DayHistory>;
  navigate: (step: -1 | 0 | 1) => void;
  openSettings?: () => void;
  reload: () => void;
  /** Told whether an edit is open, so the date can wait for it at midnight. */
  pin: (pinned: boolean) => void;
};

// Each mount owns exactly one account and date, including pending reads, preview and the editing session.
function SelectedDay({ planner, date, now, tomorrow, histories, navigate, openSettings, reload, pin }: SelectedProps) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [baseline, setBaseline] = useState<Block[] | null>(null);
  const [panel, setPanel] = useState<'menu' | 'clear' | EditorStart | null>(null);
  const [holding, setHolding] = useState(false);
  const gestureRef = useRef(false);
  const editing = !!baseline || holding;
  const close = () => setPanel(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const key = dateKey(date);
  useEffect(() => {
    if (planner) void loadDay(planner, key).then(setSnapshot);
  }, [planner, key]);
  const open = !!panel || editing;
  useEffect(() => pin(open), [pin, open]);
  useEffect(() => () => pin(false), [pin]);
  const day = snapshot?.day;
  const problem = snapshot?.problem;
  const readOnly = busy || !!problem;
  const history = day && historyFor(histories, day);
  const begin = () => {
    if (day) setBaseline((old) => old ?? day.blocks);
  };
  async function save(blocks: Block[], action: Action = 'edit') {
    if (!planner || !day || readOnly || saving.current || preview) return;
    if (!history || (action === 'tick' && (panel || editing || gestureRef.current))) return;
    close();
    saving.current = true;
    setBusy(true);
    // Show the result while the save is in flight so a released drag does not snap back.
    setSnapshot({ day: { ...day, blocks } });
    if (action !== 'tick') begin();
    try {
      const saved = await planner.saveDay({ ...day, blocks });
      setSnapshot({ day: saved });
      histories.set(key, record(history, day.blocks, saved, action));
    } catch (e) {
      setBaseline(null);
      if (e instanceof PlannerError && [401, 403].includes(e.status)) setSnapshot({ day: null, problem: 'Sign in again' });
      else setSnapshot({ day, problem: e instanceof PlannerError && e.status === 409 ? 'Plan changed elsewhere' : 'Save unconfirmed' });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // At accessibility text sizes Add block becomes its icon, and the date wraps after the weekday instead of shrinking.
  const { stacked } = useTextSize();
  const [weekday, ...rest] = formatDayTitle(date).split(' ');
  const disabled = !day || readOnly || !!preview || holding;
  // A long press on today's title previews other times of day.
  const previewable = !editing && now >= 0 && !!day;
  const togglePreview = () => day && setPreview(preview ? null : { minute: now, blocks: day.blocks });
  const color = '#fff';
  const header = (
    <View style={[s.header, { paddingTop: insets.top + 2 }]} pointerEvents={busy || holding ? 'none' : 'auto'}>
      <View style={s.row}>
        <Pressable
          style={s.action}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          disabled={!openSettings || holding || busy}
          onPress={openSettings}
        >
          <Person color={openSettings ? color : '#555'} />
        </Pressable>
        <View style={s.grow} />
        <Pressable
          style={[s.action, disabled && s.disabled]}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Day actions"
          onPress={() => setPanel('menu')}
        >
          <Text style={s.dots} maxFontSizeMultiplier={LARGEST_STANDARD}>
            •••
          </Text>
        </Pressable>
        <Pressable
          style={[s.control, stacked && s.icon, disabled && s.disabled]}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Add block"
          onPress={() => setPanel({ kind: 'add' })}
        >
          <Plus color={colors.onDarkAccent} />
          {!stacked && <Text style={s.label}>Add block</Text>}
        </Pressable>
      </View>
      <View style={s.row}>
        <Pressable
          style={s.arrow}
          disabled={now >= 0 || holding || busy}
          accessibilityRole="button"
          accessibilityLabel="Previous day"
          onPress={() => navigate(-1)}
        >
          <Chevron dir="left" color={now >= 0 ? '#555' : color} />
        </Pressable>
        <Pressable
          style={s.date}
          disabled={holding || busy}
          accessibilityRole="button"
          accessibilityLabel={formatDayTitle(date) + (now >= 0 ? ', today' : '')}
          accessibilityActions={
            holding || busy
              ? []
              : [
                  ...(now < 0 ? [{ name: 'today', label: 'Back to today' }] : []),
                  ...(previewable ? [{ name: 'preview', label: preview ? 'Stop preview' : 'Preview other times' }] : []),
                ]
          }
          onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'preview' ? togglePreview() : navigate(0))}
          onPress={() => navigate(0)}
          onLongPress={previewable ? togglePreview : undefined}
        >
          {stacked ? (
            <Text style={[s.title, s.wrapped, { color }, width < 380 && { fontSize: 18 }]} maxFontSizeMultiplier={LARGEST_STANDARD}>
              {weekday + '\n' + rest.join(' ')}
            </Text>
          ) : (
            <Text style={[s.title, { color }, width < 380 && { fontSize: 18 }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatDayTitle(date)}
            </Text>
          )}
        </Pressable>
        <Pressable
          style={s.arrow}
          accessibilityRole="button"
          disabled={holding || busy}
          accessibilityLabel="Next day"
          onPress={() => navigate(1)}
        >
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

  const swipe = useDaySwipe((step) => (step > 0 || now < 0) && navigate(step), !busy && !preview && !panel, gestureRef);
  const controls = <HistoryControls history={history} disabled={disabled} save={save} />;
  if (!planner || !day)
    return (
      <View style={s.empty} {...swipe}>
        {header}
        {!planner && <Text style={[s.notice, { color: colors.muted }]}>Starting your account…</Text>}
      </View>
    );
  return (
    <>
      <View style={s.swipe} {...swipe}>
        {header}
        <DayScreen
          day={day}
          now={preview?.minute ?? now}
          preview={preview}
          setPreview={setPreview}
          emptyLabel={tomorrow ? 'Tomorrow is clear' : 'Nothing planned'}
          readOnly={readOnly || !!panel}
          edit={setPanel}
          baseline={baseline}
          begin={begin}
          gestureRef={gestureRef}
          setHolding={setHolding}
          save={save}
          onTick={(id) => {
            if (panel || gestureRef.current || editing) return;
            if (preview) setPreview({ ...preview, blocks: tick(preview.blocks, id) });
            else void save(tick(day.blocks, id), 'tick');
          }}
        />
        {editing && (
          <View style={[s.footer, { paddingBottom: insets.bottom + 4 }]}>
            {controls}
            <View style={s.grow} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Done editing"
              style={s.control}
              disabled={busy || holding}
              onPress={() => setBaseline(null)}
            >
              <Text style={s.label}>Done</Text>
            </Pressable>
          </View>
        )}
      </View>
      {panel === 'menu' ? (
        <Sheet cancel={close}>
          <View style={s.history}>{controls}</View>
          <Pressable
            accessibilityRole="button"
            disabled={!day.blocks.length}
            style={[s.control, !day.blocks.length && s.disabled]}
            onPress={() => setPanel('clear')}
          >
            <LineIcon name="bin" color="#FF9186" />
            <Text style={[s.label, s.danger]}>Clear day</Text>
          </Pressable>
        </Sheet>
      ) : panel === 'clear' ? (
        <Sheet cancel={close}>
          <Text accessibilityRole="header" style={s.confirm}>
            Clear {formatDayTitle(date)}?
          </Text>
          <Text style={s.detail}>
            Remove {day.blocks.length} {day.blocks.length === 1 ? 'block' : 'blocks'} from this day. Saved chunks stay.
          </Text>
          <Pressable accessibilityRole="button" style={s.choice} onPress={() => save([])}>
            <Text style={[s.label, s.danger]}>Clear day</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={s.choice} onPress={close}>
            <Text style={s.label}>Cancel</Text>
          </Pressable>
        </Sheet>
      ) : (
        panel && <Editor day={day} now={now} start={panel} chunks={planner.chunks} close={close} save={save} />
      )}
    </>
  );
}

function HistoryControls({
  history,
  disabled,
  save,
}: {
  history?: DayHistory | null;
  disabled: boolean;
  save: (blocks: Block[], action: Action) => void;
}) {
  return (['undo', 'redo'] as const).map((action) => {
    const blocks = history?.[action].at(-1);
    return (
      <Pressable
        key={action}
        style={[s.control, (!blocks || disabled) && s.disabled]}
        accessibilityRole="button"
        disabled={!blocks || disabled}
        onPress={() => blocks && save(blocks, action)}
      >
        <LineIcon name={action} color={colors.onDarkAccent} />
        <Text style={s.label}>{action === 'undo' ? 'Undo' : 'Redo'}</Text>
      </Pressable>
    );
  });
}

/**
 * Touch handlers for a day's screen: swipe left for the next day, right for the previous. Takes over only a
 * clear sideways move, so taps, vertical scrolls and the reorder grip (which won't give up its touch) keep
 * working; a release that drifted vertically stays put. Keep modals outside the view these are spread on:
 * on iOS a modal's touches reach every React parent's handlers.
 */
function useDaySwipe(navigate: (step: -1 | 1) => void, enabled: boolean, gestureRef: RefObject<boolean>) {
  // Handlers are made once so a re-render mid-swipe keeps its gesture; they read the latest props here.
  const latest = useRef({ navigate, enabled });
  useEffect(() => {
    latest.current = { navigate, enabled };
  });
  // The handlers read `latest` only during a touch, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => !gestureRef.current && latest.current.enabled && claimsSwipe(g.dx, g.dy),
      onPanResponderRelease: (_, g) => {
        const step = swipeStep(g.dx, g.dy, g.vx);
        if (step && !gestureRef.current && latest.current.enabled) latest.current.navigate(step);
      },
    }),
  );
  return responder.panHandlers;
}

const s = StyleSheet.create({
  empty: { flex: 1, backgroundColor: '#000' },
  // Browsers keep vertical panning, and sideways moves reach the swipe handlers.
  swipe: { flex: 1, backgroundColor: '#000', ...(Platform.OS === 'web' ? { touchAction: 'pan-y' } : {}) },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grow: { flex: 1 },
  control: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 46 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
    marginHorizontal: 18,
    borderTopWidth: 1,
    borderColor: '#34313D',
    paddingTop: 4,
  },
  history: { flexDirection: 'row', gap: 28, borderBottomWidth: 1, borderColor: '#34313D' },
  disabled: { opacity: 0.38 },
  dots: { color: '#fff', fontSize: 14, letterSpacing: 2 },
  danger: { color: '#FF9186' },
  confirm: { fontFamily: fonts.bold, fontSize: 20, color: '#fff', marginTop: 20 },
  detail: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 23, color: '#C5C1CB', marginTop: 8, marginBottom: 16 },
  choice: { height: 48, borderTopWidth: 1, borderColor: '#34313D', alignItems: 'center', justifyContent: 'center' },
  action: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.onDarkAccent, fontFamily: fonts.bold, fontSize: 15 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  date: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, letterSpacing: -0.26 },
  wrapped: { textAlign: 'center', lineHeight: undefined },
  icon: { minWidth: 44, justifyContent: 'flex-end' },
  notice: { fontFamily: fonts.semibold, textAlign: 'center', paddingVertical: 8 },
});
