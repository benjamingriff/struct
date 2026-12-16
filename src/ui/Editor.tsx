import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { interval, propose, reorder, type Proposal } from '../domain/edit.ts';
import { plan, type Plan, type Chunk } from '../domain/planner.ts';
import { firstFree, locked, moveLater } from '../domain/schedule.ts';
import { fitSpan, formatClock, formatDuration, formatPaddedClock, setSpan, spanValue, type Span, type SpanField } from '../domain/time.ts';
import type { Block, ChunkIcon } from '../domain/types.ts';
import { IconChoices } from './IconChoices.tsx';
import { Sheet } from './Sheet.tsx';
import { ChunkGlyph, Plus, Tick } from './icons.tsx';
import { ChunkIconCircle } from './rows.tsx';
import { colors, fonts } from './theme.ts';
import { TimeWheels } from './Wheel.tsx';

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

const fields: { key: SpanField; label: string }[] = [
  { key: 'start', label: 'Start' },
  { key: 'end', label: 'End' },
  { key: 'duration', label: 'Duration' },
];
const presets = [15, 30, 45, 60, 90];

// The exact value, even an invalid one like 25:30. Only a negative value, from an end before the start, has no reading.
function fieldText(span: Span, field: SpanField) {
  const value = spanValue(span, field);
  if (value < 0) return '–';
  return field === 'duration' ? formatDuration(value) : formatPaddedClock(value);
}

function Form({ day, now, start, source, save, close, cancel }: Omit<Props, 'chunks'> & { source: Block; cancel: () => void }) {
  const [title, setTitle] = useState(source.title);
  const [icon, setIcon] = useState<ChunkIcon>(source.icon);
  const [icons, setIcons] = useState(false);
  const [span, setSpanState] = useState<Span>({ start: source.start, end: source.end });
  const [field, setField] = useState<SpanField>('duration');
  // A preset or a field switch remounts the wheels, dropping any scroll still running from before.
  const [wheels, setWheels] = useState(0);
  const [fixed, setFixed] = useState(source.timing === 'fixed');
  const [positions, setPositions] = useState(start.kind === 'positions');
  const [decision, setDecision] = useState<Proposal | null>(() =>
    start.kind === 'drop' ? reorder(day, source.id, start.before, now) : null,
  );
  const [choice, setChoice] = useState<Block[] | null>(null);
  const clear = source.timing === 'clear',
    adding = start.kind === 'add';
  // The block keeps its own copy of the name and icon, so editing it never changes the chunk it came from.
  const draft: Block = {
    ...source,
    title: title.trim(),
    icon,
    start: span.start,
    end: span.end,
    timing: clear ? 'clear' : fixed ? 'fixed' : source.timing === 'fixed' ? 'flexible' : source.timing,
  };
  const valid = span.end > span.start && plan.shape.blocks.element.safeParse(draft).success;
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
      return (
        !prev ||
        b.start !== prev.start ||
        b.end !== prev.end ||
        b.title !== prev.title ||
        b.icon !== prev.icon ||
        locked(b) !== locked(prev)
      );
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
    draft.start !== source.start ||
    draft.end !== source.end ||
    draft.title !== source.title ||
    draft.icon !== source.icon ||
    fixed !== (source.timing === 'fixed');
  // The wheels never show a number the block doesn't have, so an end or duration they can't show is brought into range first.
  const show = (next: SpanField) => {
    setSpanState((now) => fitSpan(now, next));
    setField(next);
    setWheels((n) => n + 1);
  };
  const duration = span.end - span.start;
  return (
    <Sheet title={clear ? 'Keep time clear' : adding ? 'Add block' : 'Edit block'} cancel={cancel}>
      {!clear ? (
        <View style={s.name}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Icon, ' + icon}
            accessibilityHint="Shows the icon choices"
            accessibilityState={{ expanded: icons }}
            hitSlop={8}
            onPress={() => setIcons(!icons)}
          >
            <ChunkIconCircle block={{ icon }} size={32} />
          </Pressable>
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
        </View>
      ) : null}
      {icons && !clear ? (
        <IconChoices
          value={icon}
          choose={(next) => {
            setIcon(next);
            setIcons(false);
          }}
        />
      ) : null}
      <View style={s.fields}>
        {fields.map(({ key, label }) => {
          const off = key === 'start' && fixed;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label + ', ' + fieldText(span, key)}
              accessibilityState={{ selected: field === key, disabled: off }}
              disabled={off}
              onPress={() => show(key)}
              style={[s.field, off && s.disabled]}
            >
              <Text style={[s.muted, field === key && s.on]}>{label}</Text>
              <Text style={[s.value, field === key && s.on]}>{fieldText(span, key)}</Text>
              {field === key ? <View style={s.underline} /> : null}
            </Pressable>
          );
        })}
      </View>
      <TimeWheels
        key={field + wheels}
        value={spanValue(span, field)}
        change={(value) => setSpanState((now) => setSpan(now, field, value))}
        label={fields.find((f) => f.key === field)!.label}
        maxHours={field === 'start' ? 23 : 24}
        duration={field === 'duration'}
      />
      <View style={s.presets}>
        {presets.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={'Duration ' + formatDuration(n)}
            accessibilityState={{ selected: duration === n }}
            onPress={() => {
              setSpanState((now) => setSpan(now, 'duration', n));
              show('duration');
            }}
            style={s.preset}
          >
            <Text style={[s.presetText, duration === n && s.presetOn]}>{formatDuration(n)}</Text>
          </Pressable>
        ))}
      </View>
      {!clear ? (
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={fixed}
          style={s.row}
          onPress={() => {
            if (!fixed && field === 'start') show('duration');
            setFixed(!fixed);
          }}
        >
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
          {collision ?? (!title.trim() ? 'Enter a name' : span.end <= span.start ? 'End must be after start' : 'Choose another time')}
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
  primary: { backgroundColor: colors.onDarkAccent, justifyContent: 'center', borderRadius: 10, marginVertical: 12 },
  disabled: { opacity: 0.38 },
  body: { fontSize: 16, fontFamily: fonts.semibold, color: '#fff' },
  bold: { fontFamily: fonts.bold, color: '#100F15' },
  danger: { color: '#FF9186' },
  muted: { fontFamily: fonts.medium, fontSize: 14, color: '#BDB7CA' },
  heading: { fontFamily: fonts.bold, fontSize: 17, color: '#fff', marginTop: 22, marginBottom: 8 },
  warn: { color: '#FFB69F', fontSize: 14, fontFamily: fonts.medium, marginVertical: 10 },
  name: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: 1, borderColor: '#38343D' },
  input: { flex: 1, fontSize: 19, fontFamily: fonts.semibold, color: '#fff', paddingVertical: 12 },
  fields: { flexDirection: 'row', gap: 4, borderBottomWidth: 1, borderColor: '#38343D' },
  field: { flex: 1, alignItems: 'center', gap: 6, paddingTop: 16, paddingBottom: 13 },
  value: { fontSize: 23, fontFamily: fonts.semibold, color: '#fff', fontVariant: ['tabular-nums'], letterSpacing: -0.6 },
  on: { color: colors.onDarkAccent },
  underline: { position: 'absolute', left: '6%', right: '6%', bottom: -1, height: 2, backgroundColor: colors.onDarkAccent },
  presets: { flexDirection: 'row', gap: 4, paddingBottom: 9, borderBottomWidth: 1, borderColor: '#38343D' },
  preset: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  presetText: { fontSize: 15, fontFamily: fonts.semibold, color: colors.onDarkAccent },
  presetOn: { textDecorationLine: 'underline' },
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
