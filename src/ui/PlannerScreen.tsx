import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Storage } from 'expo-sqlite/kv-store';
import { localPlanner, loadDay, type Planner, type Snapshot } from '../data/days.ts';
import { mobilePlanner, PlannerError, type Session } from '../data/planner.ts';
import { dateKey, localDay, navigateDay, tick, type Preview } from '../domain/day.ts';
import type { Block } from '../domain/types.ts';
import { formatDayTitle } from '../domain/time.ts';
import { useDay } from './useDay.ts';
import { DayScreen } from './DayScreen.tsx';
import { Sheet } from './Sheet.tsx';
import { Planning } from './Planning.tsx';
import { Chevron, Lock, Person } from './icons.tsx';
import { colors, fonts } from './theme.ts';

export type Connection = Session & { baseUrl: string };

export function PlannerScreen({ connection }: { connection?: Connection }) {
  const [person, setPerson] = useState('Ada');
  const [choosing, setChoosing] = useState(false);
  const [clock, setClock] = useDay();
  const [planning, setPlanning] = useState(false);
  const [reload, setReload] = useState(0);
  const date = clock.selected ?? clock.today;
  const [source] = useState(() => connection && mobilePlanner(connection.baseUrl, connection));
  const account = connection?.userId ?? person;
  const key = dateKey(date);
  const change = (step: -1 | 0 | 1) => {
    setClock((c) => navigateDay(c, step));
    if (!step) setReload((r) => r + 1);
  };
  return (
    <>
      <SelectedDay
        key={JSON.stringify([account, key, reload])}
        source={source}
        date={date}
        now={clock.selected ? -1 : clock.minute}
        tomorrow={+localDay(clock.today, 1) === +date}
        planning={planning}
        toggle={() => setPlanning(!planning)}
        navigate={change}
        person={person}
        switchPerson={connection ? undefined : () => setChoosing(true)}
        reload={() => setReload((r) => r + 1)}
      />
      {choosing ? (
        <Sheet title="Whose plan?" cancel={() => setChoosing(false)}>
          {['Ada', 'Rory'].map((name) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: name === person }}
              onPress={() => {
                setPerson(name);
                setChoosing(false);
              }}
            >
              <Text style={[s.label, { paddingVertical: 14, color: name === person ? colors.onDarkAccent : '#fff' }]}>{name}</Text>
            </Pressable>
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

type SelectedProps = {
  source?: Planner;
  date: Date;
  now: number;
  tomorrow: boolean;
  planning: boolean;
  toggle: () => void;
  navigate: (step: -1 | 0 | 1) => void;
  person: string;
  switchPerson?: () => void;
  reload: () => void;
};

// Each mount owns exactly one account and date, including pending reads, preview and undo.
function SelectedDay({ source, date, now, tomorrow, planning, toggle, navigate, person, switchPerson, reload }: SelectedProps) {
  const [planner] = useState(() => source ?? localPlanner(person, Storage));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [history, setHistory] = useState<Block[][]>([]);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const key = dateKey(date);
  useEffect(() => {
    void loadDay(planner, key).then(setSnapshot);
  }, [planner, key]);
  const day = snapshot?.day;
  const problem = snapshot?.problem;
  const readOnly = busy || !!problem;
  async function save(blocks: Block[], action: 'edit' | 'tick' | 'undo' = 'edit') {
    if (!day || readOnly || saving.current || preview) return;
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
        {switchPerson ? (
          <Pressable style={s.action} accessibilityRole="button" accessibilityLabel={person + ', switch person'} onPress={switchPerson}>
            <Text style={[s.label, { color }]}>{person === 'Ada' ? 'AL' : 'RK'}</Text>
          </Pressable>
        ) : (
          <View style={s.action}>
            <Person color={color} />
          </View>
        )}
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
  if (!day) return <View style={s.empty}>{header('#FFFFFF')}</View>;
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
      />
    );
  return (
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
    />
  );
}

const s = StyleSheet.create({
  empty: { flex: 1, backgroundColor: '#000' },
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
