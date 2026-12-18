import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { interval } from '../domain/edit.ts';
import { destinations, place, type Destination, type Placement } from '../domain/placement.ts';
import { plan, type Plan, type Chunk } from '../domain/planner.ts';
import { firstFree, locked, moveLater, withLock } from '../domain/schedule.ts';
import {
  fitSpan,
  formatClock,
  formatDuration,
  formatPaddedClock,
  setSpan,
  spanValue,
  spokenDuration,
  spokenInterval,
  type Span,
  type SpanField,
} from '../domain/time.ts';
import type { Block } from '../domain/types.ts';
import { IconChoices } from './IconChoices.tsx';
import { Sheet } from './Sheet.tsx';
import { Chevron, LineIcon, Lock, Plus, Tick } from './icons.tsx';
import { ChunkIconCircle } from './rows.tsx';
import { colors, fonts } from './theme.ts';
import { TimeWheels } from './Wheel.tsx';
import { useTextSize } from './textSize.ts';

export type EditorStart = { kind: 'add'; at?: number } | { kind: 'edit' | 'positions' | 'later'; block: Block };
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
  disabled,
  done,
  label,
}: {
  children: ReactNode;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  done?: boolean;
  /** What VoiceOver says, when the visible text would read badly. */
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={[s.row, (done || primary) && s.centered, primary && s.primary, disabled && s.disabled]}
    >
      {typeof children === 'string' ? <Text style={[s.body, primary && s.bold, done && s.on]}>{children}</Text> : children}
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

  const [all, setAll] = useState(false);
  const list = all ? items?.slice().sort((a, b) => a.title.localeCompare(b.title)) : items?.slice(0, 3);
  return (
    <Sheet cancel={close}>
      {!all && (
        <>
          <Action onPress={() => choose({ title: '', duration: 30, icon: 'star' })}>
            <Plus color="#fff" />
            <Text style={s.body}>New one-off</Text>
          </Action>
          <Action onPress={() => choose({ title: 'Keep clear', duration: 15, icon: 'star' }, true)}>
            <Lock color="#fff" />
            <Text style={s.body}>Keep time clear</Text>
          </Action>
          <Text style={s.heading}>Top chunks</Text>
        </>
      )}
      {list?.map((c) => (
        <Action key={c.id} label={c.title + ', ' + spokenDuration(c.duration)} onPress={() => choose(c)}>
          <ChunkIconCircle block={c} />
          <Text style={[s.body, s.flex]}>{c.title}</Text>
          <Text style={s.muted}>{formatDuration(c.duration)}</Text>
          <Plus color={colors.onDarkAccent} />
        </Action>
      ))}
      {!items?.length && <Text style={s.muted}>{items === null ? 'Could not load chunks' : items ? 'No saved chunks' : 'Loading…'}</Text>}
      {all ? (
        <Action done onPress={() => setAll(false)}>
          Done
        </Action>
      ) : (
        <Action onPress={() => setAll(true)}>
          <Text style={[s.body, s.flex, s.on]}>All chunks</Text>
          <Chevron dir="right" color={colors.onDarkAccent} />
        </Action>
      )}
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

  if (start.kind === 'later') {
    const result = moveLater(day, source.id, now);
    const next = result?.find((b) => b.id === source.id);
    return (
      <Sheet cancel={close}>
        <Text style={s.heading}>Later today</Text>
        {next && result ? (
          <>
            <View style={s.row}>
              <Text style={[s.body, s.flex]}>{source.title}</Text>
              <Text style={s.body}>{interval(next)}</Text>
            </View>
            <Action primary onPress={() => save(result)}>
              Apply changes
            </Action>
          </>
        ) : (
          <Text style={s.muted}>No room left today</Text>
        )}
        <Action done onPress={close}>
          Cancel
        </Action>
      </Sheet>
    );
  }
  return <Form {...{ day, now, start, source, save, close }} />;
}
const fields: { key: SpanField; label: string }[] = [
  { key: 'start', label: 'Start' },
  { key: 'end', label: 'End' },
  { key: 'duration', label: 'Duration' },
];
const presets = [15, 30, 45, 60, 90];

// The exact value, even an invalid one like 25:30. Only a negative value, from an end before the start, has no reading.
function fieldText(span: Span, field: SpanField, spoken = false) {
  const value = spanValue(span, field);
  if (value < 0) return spoken ? 'none' : '–';
  if (field !== 'duration') return formatPaddedClock(value);
  return spoken ? spokenDuration(value) : formatDuration(value);
}

function TimeEditor({ initial, cancel, done }: { initial: Span; cancel: () => void; done: (span: Span) => void }) {
  const [span, setSpanState] = useState<Span>({ start: initial.start, end: initial.end });
  const [field, setField] = useState<SpanField>('duration');
  const [wheels, setWheels] = useState(0);
  // The wheels never show a number the block doesn't have, so an end or duration they can't show is brought into range first.
  const show = (next: SpanField) => {
    setSpanState((now) => fitSpan(now, next));
    setField(next);
    setWheels((n) => n + 1);
  };
  const duration = span.end - span.start;
  // At accessibility text sizes the three fields become rows and the presets wrap, so nothing overlaps.
  const { stacked } = useTextSize();
  return (
    <Sheet cancel={cancel}>
      <View style={!stacked && s.fields}>
        {fields.map(({ key, label }) => {
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label + ', ' + fieldText(span, key, true)}
              accessibilityState={{ selected: field === key }}
              onPress={() => show(key)}
              style={stacked ? s.row : s.field}
            >
              <Text style={[s.muted, stacked && s.flex, field === key && s.on]}>{label}</Text>
              <Text style={[s.value, field === key && s.on]}>{fieldText(span, key)}</Text>
              {field === key && !stacked ? <View style={s.underline} /> : null}
            </Pressable>
          );
        })}
      </View>
      <TimeWheels
        compact
        key={field + wheels}
        value={spanValue(span, field)}
        change={(value) => setSpanState((now) => setSpan(now, field, value))}
        label={fields.find((f) => f.key === field)!.label}
        maxHours={field === 'start' ? 23 : 24}
        duration={field === 'duration'}
      />
      <View style={[s.presets, stacked && s.wrap]}>
        {presets.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={spokenDuration(n)}
            accessibilityState={{ selected: duration === n }}
            onPress={() => {
              setSpanState((now) => setSpan(now, 'duration', n));
              show('duration');
            }}
            style={stacked ? s.loose : s.preset}
          >
            <Text style={[s.presetText, duration === n && s.presetOn]}>{formatDuration(n)}</Text>
          </Pressable>
        ))}
      </View>

      <Action done onPress={() => done(span)}>
        Done
      </Action>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#38343D',
  },
  centered: { justifyContent: 'center', borderBottomWidth: 0 },
  identity: { borderBottomWidth: 0 },
  caption: { marginLeft: 42, color: '#CAC5D2', fontSize: 14, fontFamily: fonts.medium },
  struck: { textDecorationLine: 'line-through' },
  selected: { backgroundColor: colors.onDarkAccent },
  flex: { flex: 1 },
  primary: { backgroundColor: colors.onDarkAccent, justifyContent: 'center', borderRadius: 10, marginTop: 12 },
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
  value: { fontSize: 19, fontFamily: fonts.semibold, color: '#fff', fontVariant: ['tabular-nums'], letterSpacing: -0.6 },
  on: { color: colors.onDarkAccent },
  underline: { position: 'absolute', left: '6%', right: '6%', bottom: -1, height: 2, backgroundColor: colors.onDarkAccent },
  presets: { flexDirection: 'row', gap: 4, paddingBottom: 9, borderBottomWidth: 1, borderColor: '#38343D' },
  preset: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  wrap: { flexWrap: 'wrap', justifyContent: 'center', columnGap: 18 },
  loose: { minHeight: 44, justifyContent: 'center' },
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

export type Move = Extract<Placement, { block: Block }>;
const lengthText = (b: Block) => formatDuration(b.end - b.start);

export function Shorten({ source, move, cancel, accept }: { source: Block; move: Move; cancel: () => void; accept: () => void }) {
  const { block, blocks } = move;
  const next = blocks.find((b) => b.start >= block.end);
  return (
    <Sheet cancel={cancel}>
      <View
        style={[s.name, s.identity]}
        accessible
        accessibilityLabel={`${block.title}, shorten from ${spokenDuration(source.end - source.start)} to ${spokenDuration(block.end - block.start)}`}
      >
        {block.timing === 'clear' ? <Lock color={colors.onDarkAccent} /> : <ChunkIconCircle block={block} size={32} />}
        <Text style={[s.body, s.flex]}>{block.title}</Text>
        <Text style={s.muted}>
          <Text style={s.struck}>{lengthText(source)}</Text> → <Text style={s.body}>{lengthText(block)}</Text>
        </Text>
      </View>
      <Text
        style={s.caption}
        accessibilityLabel={spokenInterval(block.start, block.end) + ', ' + (next ? 'before ' + next.title : 'before bedtime')}
      >
        {interval(block)} · {next ? 'Before ' + next.title : 'Before bedtime'}
      </Text>
      <Action primary onPress={accept}>
        Shorten and Move
      </Action>
    </Sheet>
  );
}

/**
 * The form's validation message. Android reads it as a live region. iOS has none, so a changed message is announced,
 * queued after whatever VoiceOver is reading. The first message shows with the sheet and is read with it.
 */
function Warning({ error, announcedRef }: { error?: string; announcedRef: RefObject<string | null | undefined> }) {
  useEffect(() => {
    if (announcedRef.current !== null && error && error !== announcedRef.current && Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibilityWithOptions(error, { queue: true });
    announcedRef.current = error;
  }, [error, announcedRef]);
  return error ? (
    <Text accessibilityLiveRegion="polite" style={s.warn}>
      {error}
    </Text>
  ) : null;
}

function position(day: Plan, d: Destination, first: boolean) {
  const title = (id: string) => day.blocks.find((b) => b.id === id)?.title;
  if (d.edge === 'end') return d.before ? 'Before ' + title(d.before) : 'End of day';
  if (first || !d.after) return 'First';
  if (!d.before) return 'Last';
  return d.from === d.to ? 'Before ' + title(d.before) : 'After ' + title(d.after);
}

type Selection = { key: string; input: Block; move: Move };

function Form({ day, now, start, source, save, close }: Omit<Props, 'chunks'> & { source: Block }) {
  const adding = start.kind === 'add';
  const clear = source.timing === 'clear';
  const [draft, setDraft] = useState(source);
  const [icons, setIcons] = useState(false);
  const [page, setPage] = useState<'form' | 'time' | 'order'>(start.kind === 'positions' ? 'order' : 'form');
  const [choice, setChoice] = useState<Selection | null>(null);
  const [short, setShort] = useState<Selection | null>(null);
  // Opened from a grip and the form not yet shown: dismissing the order list returns to Day.
  const [grip, setGrip] = useState(start.kind === 'positions');
  // The last error read out, kept across the time and order pages. Null until the form first shows.
  const announced = useRef<string | null | undefined>(null);
  const back = () => {
    setGrip(false);
    setPage('form');
  };
  const choose = (selection: Selection) => {
    setDraft({ ...selection.move.block, title: draft.title });
    setChoice(selection);
    setShort(null);
    back();
  };
  const block = { ...draft, title: draft.title.trim() };
  if (page === 'time')
    return (
      <TimeEditor
        initial={draft}
        cancel={back}
        done={(span) => {
          if (span.start !== draft.start || span.end !== draft.end) {
            const updated = { ...draft, ...span };
            // A duration adjustment at the same insertion point may still need to push neighbours.
            const result = choice && span.start === draft.start && place(day, updated, choice.key, now);
            setChoice(
              choice && result && result.kind === 'full' && result.block.start === span.start
                ? { key: choice.key, input: updated, move: result }
                : null,
            );
            setDraft(!adding && span.start !== draft.start ? withLock(updated, false) : updated);
          }
          back();
        }}
      />
    );
  if (short) return <Shorten source={draft} move={short.move} cancel={() => setShort(null)} accept={() => choose(short)} />;
  if (page === 'order') {
    const targets = destinations(day, block, now);
    const leave = grip ? close : back;
    return (
      <Sheet cancel={leave}>
        {targets.map((d, index) => {
          const move = place(day, block, d.key, now);
          const label = position(day, d, index === 0);
          if (move.kind === 'impossible' || move.kind === 'unchanged')
            return (
              <View key={d.key} accessible style={s.row}>
                <Text style={[s.muted, s.flex]}>{label}</Text>
                <Text style={[s.muted, s.flex]}>{move.kind === 'impossible' ? move.reason : interval(block) + ' · Current'}</Text>
              </View>
            );
          const selection = { key: d.key, input: block, move };
          return (
            <Action key={d.key} onPress={() => (move.kind === 'shorten' ? setShort(selection) : choose(selection))}>
              <Text style={[s.body, s.flex]}>{label}</Text>
              <Text style={[s.muted, move.kind === 'shorten' && s.danger]}>
                {move.kind === 'shorten' ? 'Shorten · ' : ''}
                {interval(move.block)}
              </Text>
            </Action>
          );
        })}
        {!targets.length && <Text style={s.warn}>No positions available</Text>}
        <Action done onPress={leave}>
          Done
        </Action>
      </Sheet>
    );
  }
  // Always replay against the committed day. Never chain shifts from an abandoned destination.
  const replay = choice && place(day, choice.input, choice.key, now);
  const move = replay && 'blocks' in replay ? replay : null;
  const others = (move?.blocks ?? day.blocks).filter((b) => b.id !== source.id);
  const blocks = [...others, block].sort((a, b) => a.start - b.start);
  const collision = others.find((b) => b.start < block.end && block.start < b.end);
  const changed =
    adding ||
    source.title !== block.title ||
    source.icon !== block.icon ||
    source.start !== block.start ||
    source.end !== block.end ||
    locked(source) !== locked(block);
  function validationError() {
    if (choice && (!move || move.block.start !== block.start || move.block.end !== block.end || move.kind !== choice.move.kind))
      return 'Choose a new position';
    if (block.start < day.wake) return 'Day starts at ' + formatClock(day.wake);
    if ((adding || block.start !== source.start) && block.start < now) return 'Choose a time from now';
    if (block.end <= block.start) return 'End must be after start';
    if (block.end > day.bed) return 'Bedtime is ' + formatClock(day.bed);
    if (collision) return collision.title + ' occupies ' + interval(collision);
    if (!block.title) return 'Enter a name';
    if (!plan.safeParse({ ...day, blocks }).success) return 'Check the block details';
  }
  const error = validationError();
  return (
    <Sheet cancel={close}>
      <View style={s.name}>
        {clear ? (
          <>
            <Lock color={colors.onDarkAccent} open={!locked(block)} />
            <Text style={[s.body, s.flex]}>Keep time clear</Text>
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose icon"
              aria-expanded={icons}
              hitSlop={6}
              onPress={() => setIcons(!icons)}
            >
              <ChunkIconCircle block={draft} size={32} />
            </Pressable>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft({ ...draft, title })}
              placeholder="Block name"
              placeholderTextColor="#AAA5B5"
              accessibilityLabel="Block name"
              style={s.input}
              autoFocus={!source.title}
              maxLength={256}
            />
          </>
        )}
        {!adding && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clear ? 'Release time' : 'Remove block'}
            hitSlop={10}
            onPress={() => save(day.blocks.filter((b) => b.id !== source.id))}
          >
            <LineIcon name="bin" color="#FF9186" />
          </Pressable>
        )}
      </View>
      {icons && (
        <IconChoices
          value={draft.icon}
          choose={(icon) => {
            setDraft({ ...draft, icon });
            setIcons(false);
          }}
        />
      )}
      <Action onPress={() => setPage('time')}>
        <Text style={[s.body, s.flex]}>Time</Text>
        <Text style={[s.muted, s.on]}>
          {formatClock(block.start)} to {formatClock(block.end)}
        </Text>
        <Chevron dir="right" color={colors.onDarkAccent} />
      </Action>
      {!adding && source.start >= now && (
        <Action disabled={!block.title || block.end <= block.start} onPress={() => setPage('order')}>
          <Text style={[s.body, s.flex]}>Change order</Text>
          <Chevron dir="right" color="#fff" />
        </Action>
      )}
      {(!clear || !adding) && (
        <Pressable
          accessibilityRole="checkbox"
          aria-checked={locked(block)}
          style={s.row}
          onPress={() => setDraft(withLock(draft, !locked(draft)))}
        >
          <Text style={[s.body, s.flex]}>Fixed start</Text>
          <View style={[s.check, locked(block) && s.selected]}>{locked(block) && <Tick color={colors.ink} />}</View>
        </Pressable>
      )}
      <Warning error={error} announcedRef={announced} />
      <Action primary disabled={!changed || !!error} onPress={() => save(blocks)}>
        {adding ? (clear ? 'Keep time clear' : 'Add block') : 'Save'}
      </Action>
    </Sheet>
  );
}
