import { useEffect, useState, type ReactNode } from 'react';
import { type GestureResponderEvent, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { interval, propose, reorder, type Proposal } from '../domain/edit.ts';
import { plan, type Plan, type Chunk } from '../domain/planner.ts';
import { firstFree, locked, moveLater } from '../domain/schedule.ts';
import { formatClock, formatDuration } from '../domain/time.ts';
import type { Block } from '../domain/types.ts';
import { Sheet } from './Sheet.tsx';
import { ChunkGlyph, Plus, Tick } from './icons.tsx';
import { colors, fonts } from './theme.ts';

export type EditorStart =
  | { kind: 'add'; at?: number }
  | { kind: 'edit' | 'positions' | 'later'; block: Block }
  | { kind: 'drop'; block: Block; before: string | null };

type Props = {
  day: Plan;
  now: number;
  start: EditorStart;
  chunks: () => Promise<Chunk[]>;
  save: (blocks: Block[]) => void;
  close: () => void;
};

function Action({
  children,
  onPress,
  primary,
  danger,
  disabled,
}: {
  children: ReactNode;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[s.row, primary && s.primary, disabled && s.disabled]}
    >
      {typeof children === 'string' ? <Text style={[s.body, primary && s.bold, danger && s.danger]}>{children}</Text> : children}
    </Pressable>
  );
}

function Library({
  chunks,
  choose,
  close,
}: Pick<Props, 'chunks' | 'close'> & { choose: (seed: Pick<Chunk, 'icon' | 'title' | 'duration'>, clear?: boolean) => void }) {
  const [items, setItems] = useState<Chunk[] | null>();
  useEffect(() => {
    void chunks().then(setItems, () => setItems(null));
  }, [chunks]);
  return (
    <Sheet title="Add block" cancel={close}>
      <Action onPress={() => choose({ title: '', duration: 30, icon: 'star' })}>
        <Plus color="#fff" />
        <Text style={s.body}>New one-off</Text>
      </Action>
      <Action onPress={() => choose({ title: 'Keep clear', duration: 15, icon: 'star' }, true)}>Ⅱ Keep time clear</Action>
      <Text style={s.heading}>Reusable chunks</Text>
      {items?.map((c) => (
        <Action key={c.id} onPress={() => choose(c)}>
          <ChunkGlyph icon={c.icon} color={colors.onDarkAccent} size={20} />
          <Text style={[s.body, s.flex]}>{c.title}</Text>
          <Text style={s.muted}>{formatDuration(c.duration)}</Text>
          <Plus color={colors.onDarkAccent} />
        </Action>
      ))}
      {!items?.length ? (
        <Text style={s.muted}>{items === null ? 'Could not load chunks' : items ? 'No saved chunks' : 'Loading…'}</Text>
      ) : null}
    </Sheet>
  );
}

export function Editor({ day, now, start, chunks, save, close }: Props) {
  const [source, setSource] = useState(start.kind === 'add' ? null : start.block);
  if (!source)
    return (
      <Library
        chunks={chunks}
        close={close}
        choose={({ icon, title, duration }, clear) => {
          const from = Math.max(now, day.wake);
          const time =
            (start.kind === 'add' ? start.at : undefined) ?? firstFree(day, from, duration) ?? Math.max(day.wake, day.bed - duration);
          const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
          setSource({ id, title, icon, start: time, end: time + duration, done: false, timing: clear ? 'clear' : 'flexible' });
        }}
      />
    );
  return (
    <Form
      day={day}
      now={now}
      start={start}
      source={source}
      save={save}
      close={close}
      cancel={start.kind === 'add' ? () => setSource(null) : close}
    />
  );
}

function parseStart(text: string) {
  const match = /^(\d{1,2}):?([0-5]\d)$/.exec(text);
  return match && Number(match[1]) < 24 ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

function TimeField({
  label,
  text,
  set,
  step,
  disabled,
}: {
  label: string;
  text: string;
  set: (value: string) => void;
  step: (delta: number) => void;
  disabled?: boolean;
}) {
  const button = (delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={(delta < 0 ? 'Decrease ' : 'Increase ') + label.toLowerCase()}
      disabled={disabled}
      onPress={() => step(delta)}
      style={s.step}
    >
      <Text style={s.sign}>{delta < 0 ? '−' : '+'}</Text>
    </Pressable>
  );
  return (
    <View style={s.row}>
      <Text style={[s.body, s.flex]}>{label}</Text>
      <View style={[s.pair, disabled && s.disabled]}>
        {button(-5)}
        <TextInput
          style={s.number}
          accessibilityLabel={label}
          value={text}
          onChangeText={set}
          editable={!disabled}
          selectTextOnFocus
          keyboardType="number-pad"
          maxLength={5}
        />
        {button(5)}
      </View>
    </View>
  );
}

// The rail stays within this opening. Exact entry and the steppers also allow moves across it.
function GapPosition({ day, draft, set }: { day: Plan; draft: Block; set: (time: string) => void }) {
  const [width, setWidth] = useState(0);
  let from = day.wake,
    until = day.bed;
  for (const b of day.blocks) {
    if (b.id === draft.id) continue;
    if (b.end <= draft.start) from = Math.max(from, b.end);
    if (b.start >= draft.end) until = Math.min(until, b.start);
  }
  const last = until - (draft.end - draft.start);
  if (last <= from) return null;
  const change = (value: number) => set(formatClock(Math.max(from, Math.min(last, value))));
  const position = (event: GestureResponderEvent) => {
    if (!width) return;
    const fraction = event.nativeEvent.locationX / width;
    change(fraction >= 1 ? last : from + Math.round((fraction * (last - from)) / 5) * 5);
  };
  return (
    <View style={s.row}>
      <Text style={s.muted}>{formatClock(from)}</Text>
      <View
        style={s.track}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Position within free time"
        accessibilityValue={{ min: from, max: last, now: draft.start, text: formatClock(draft.start) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => change(draft.start + (e.nativeEvent.actionName === 'increment' ? 5 : -5))}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={position}
        onResponderMove={position}
      >
        <View pointerEvents="none" style={s.rail} />
        <View pointerEvents="none" style={[s.thumb, { left: ((draft.start - from) / (last - from)) * width - 8 }]} />
      </View>
      <Text style={s.muted}>{formatClock(last)}</Text>
    </View>
  );
}

function Form({ day, now, start, source, save, close, cancel }: Omit<Props, 'chunks'> & { source: Block; cancel: () => void }) {
  const [title, setTitle] = useState(source.title);
  const [time, setTime] = useState(formatClock(source.start));
  const [length, setLength] = useState(String(source.end - source.start));
  const [fixed, setFixed] = useState(source.timing === 'fixed');
  const [positions, setPositions] = useState(start.kind === 'positions');
  const [decision, setDecision] = useState<Proposal | null>(() =>
    start.kind === 'drop' ? reorder(day, source.id, start.before, now) : null,
  );
  const [choice, setChoice] = useState<Block[] | null>(null);
  const clear = source.timing === 'clear',
    adding = start.kind === 'add';
  const at = parseStart(time);
  const duration = /^\d{1,4}$/.test(length) ? Number(length) : NaN;
  const draft: Block = {
    ...source,
    title: title.trim(),
    start: at,
    end: at + duration,
    timing: clear ? 'clear' : fixed ? 'fixed' : source.timing === 'fixed' ? 'flexible' : source.timing,
  };
  const valid = Number.isInteger(at) && duration > 0 && duration <= 1440 && plan.shape.blocks.element.safeParse(draft).success;
  const proposal = valid ? propose(day, draft) : null;
  const collision = proposal && !Array.isArray(proposal) ? proposal.reason : null;
  const back = () => {
    if (start.kind === 'drop') close();
    else setDecision(null);
  };
  const commit = (blocks: Block[]) => {
    save(blocks);
    close();
  };
  const later = start.kind === 'later';
  const review = later ? moveLater(day, source.id, now) : (choice ?? (Array.isArray(decision) ? decision : null));
  if (review || later) {
    const old = new Map(day.blocks.map((b) => [b.id, b]));
    const changes = review?.filter((b) => {
      const prev = old.get(b.id);
      return !prev || b.start !== prev.start || b.end !== prev.end || b.title !== prev.title || locked(b) !== locked(prev);
    });
    return (
      <Sheet
        title={later ? 'Later today' : positions || start.kind === 'drop' ? 'Review order' : 'Review new times'}
        cancel={later ? close : choice ? () => setChoice(null) : back}
      >
        {changes?.map((b) => (
          <View key={b.id} style={s.row}>
            <Text style={[s.body, s.flex]}>{b.title}</Text>
            <Text style={s.body}>{interval(b)}</Text>
          </View>
        ))}
        {review && changes?.length ? (
          <Action primary onPress={() => commit(review)}>
            Apply changes
          </Action>
        ) : (
          <Text style={s.muted}>{later ? 'No room left today' : 'No times change'}</Text>
        )}
      </Sheet>
    );
  }
  if (decision && !Array.isArray(decision)) {
    const order = positions || start.kind === 'drop';
    return (
      <Sheet title={order ? 'Order won’t fit' : 'Time conflict'} cancel={back}>
        <Text style={s.body}>
          {draft.title} · {interval(draft)}
        </Text>
        <Text style={s.warn}>{decision.reason}</Text>
        {decision.choices.map((option) => (
          <Action key={option.label} onPress={() => setChoice(option.blocks)}>
            {option.label}
          </Action>
        ))}
        {!decision.choices.length ? <Text style={s.muted}>Try a shorter block or a different start.</Text> : null}
        {!order ? (
          <Action primary onPress={back}>
            Edit times
          </Action>
        ) : null}
      </Sheet>
    );
  }
  if (positions) {
    const others = day.blocks.filter((b) => b.id !== source.id && b.end > now).sort((a, b) => a.start - b.start);
    const move = (before: string | null) => {
      const result = reorder(day, source.id, before, now);
      if (result) setDecision(result);
      else close();
    };
    return (
      <Sheet title={'Move ' + source.title} cancel={start.kind === 'positions' ? close : () => setPositions(false)}>
        {others.map((b) => (
          <Action key={b.id} onPress={() => move(b.id)}>
            <Text style={[s.body, s.flex]}>Before {b.title}</Text>
            <Text style={s.muted}>{formatClock(b.start)}</Text>
          </Action>
        ))}
        <Action onPress={() => move(null)}>At the end</Action>
      </Sheet>
    );
  }
  const changed =
    draft.start !== source.start || draft.end !== source.end || draft.title !== source.title || fixed !== (source.timing === 'fixed');
  const stepStart = (delta: number) =>
    setTime(formatClock(Math.max(day.wake, Math.min(day.bed - 1, (Number.isFinite(at) ? at : source.start) + delta))));
  const stepDuration = (delta: number) => setLength(String(Math.max(1, Math.min(1440, (duration || source.end - source.start) + delta))));
  return (
    <Sheet title={clear ? 'Keep time clear' : adding ? 'Add block' : 'Edit block'} cancel={cancel}>
      {!clear ? (
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Block name"
          placeholderTextColor="#AAA5B5"
          accessibilityLabel="Block name"
          style={s.input}
          autoFocus={!title}
          maxLength={256}
        />
      ) : null}
      <TimeField label="Start" text={time} set={setTime} step={stepStart} disabled={fixed} />
      <TimeField label="Duration (min)" text={length} set={setLength} step={stepDuration} />
      {Array.isArray(proposal) && !fixed ? <GapPosition day={day} draft={draft} set={setTime} /> : null}
      <View style={s.row}>
        <Text style={[s.muted, s.flex]}>Ends at</Text>
        <Text style={s.body}>{Number.isFinite(draft.end) ? (draft.end > day.bed ? 'After bedtime' : formatClock(draft.end)) : '?'}</Text>
      </View>
      {!clear ? (
        <Pressable accessibilityRole="checkbox" aria-checked={fixed} style={s.row} onPress={() => setFixed(!fixed)}>
          <Text style={[s.body, s.flex]}>Fixed start</Text>
          <View style={s.check}>{fixed ? <Tick color={colors.onDarkAccent} /> : null}</View>
        </Pressable>
      ) : null}
      {!adding && !locked(source) && source.end > now ? (
        <Action disabled={changed} onPress={() => setPositions(true)}>
          Change order
        </Action>
      ) : null}
      {collision || !valid ? (
        <Text accessibilityLiveRegion="polite" style={s.warn}>
          {collision ?? (!title.trim() ? 'Enter a name' : 'Enter a 24-hour start and duration in minutes')}
        </Text>
      ) : null}
      <Action
        primary
        disabled={!proposal || (!adding && !changed)}
        onPress={() => {
          if (Array.isArray(proposal)) commit(proposal);
          else setDecision(proposal);
        }}
      >
        {collision ? 'Review conflict' : adding ? (clear ? 'Keep clear' : 'Add block') : 'Save'}
      </Action>
      {!adding ? (
        <Action danger onPress={() => commit(day.blocks.filter((b) => b.id !== source.id))}>
          {clear ? 'Release time' : 'Remove block'}
        </Action>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#38343D',
  },
  flex: { flex: 1 },
  track: { flex: 1, marginHorizontal: 6, height: 44, justifyContent: 'center' },
  rail: { height: 2, backgroundColor: '#62577D' },
  thumb: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: colors.onDarkAccent },
  primary: { backgroundColor: colors.onDarkAccent, justifyContent: 'center', borderRadius: 10, marginVertical: 12 },
  disabled: { opacity: 0.38 },
  body: { fontSize: 16, fontFamily: fonts.semibold, color: '#fff' },
  bold: { fontFamily: fonts.bold, color: '#100F15' },
  danger: { color: '#FF9186' },
  muted: { fontFamily: fonts.medium, fontSize: 14, color: '#BDB7CA' },
  heading: { fontFamily: fonts.bold, fontSize: 17, color: '#fff', marginTop: 22, marginBottom: 8 },
  warn: { color: '#FFB69F', fontSize: 14, fontFamily: fonts.medium, marginVertical: 10 },
  input: { fontSize: 18, fontFamily: fonts.semibold, color: '#fff', paddingVertical: 12 },
  pair: { flexDirection: 'row', alignItems: 'center' },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sign: { fontSize: 22, color: colors.onDarkAccent },
  number: {
    width: 66,
    fontFamily: fonts.semibold,
    fontVariant: ['tabular-nums'],
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    paddingVertical: 8,
  },
  check: {
    height: 22,
    width: 22,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.onDarkAccent,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
