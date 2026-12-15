import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nudge, type Preview } from '../domain/day.ts';
import { buildDay, type Row } from '../domain/timeline.ts';
import { formatClock, formatDuration } from '../domain/time.ts';
import type { Block, DayPlan } from '../domain/types.ts';
import { colors, fonts } from './theme.ts';
import { Lock } from './icons.tsx';
import { CheckButton, ChunkIconCircle, DayMarker, EarlierSummary, Progress, Rail, timeline as t } from './rows.tsx';

type Props = {
  header: ReactNode;
  plan: DayPlan;
  now: number;
  onTick: (id: string) => void;
  readOnly: boolean;
  preview: Preview | null;
  setPreview: (preview: Preview | null) => void;
  emptyLabel: string;
  startPlanning: () => void;
};

/** The locked Day mode: the plan from now to bedtime on Planning's timeline, with ticks and live progress but no editing. */
export function DayScreen({ header, plan, now, onTick, readOnly, preview, setPreview, emptyLabel, startPlanning }: Props) {
  const { bottom } = useSafeAreaInsets();
  const [earlierOpen, setEarlierOpen] = useState(false);
  const tick = readOnly ? undefined : onTick;
  const { earlier, rows } = buildDay(plan, now);

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      {header}
      {preview ? (
        <View style={s.preview}>
          {[-60, -15, 15, 60].map((delta) => (
            <PreviewButton
              key={delta}
              text={(delta < 0 ? '−' : '+') + formatDuration(Math.abs(delta))}
              onPress={() => setPreview(nudge(preview, delta))}
            />
          ))}
          <Text style={s.previewTime}>{formatClock(now)}</Text>
          <PreviewButton text="Live" onPress={() => setPreview(null)} />
        </View>
      ) : null}
      <ScrollView contentContainerStyle={[s.list, { paddingBottom: bottom + 16 }]} showsVerticalScrollIndicator={false}>
        {!plan.blocks.length ? (
          <>
            {now < plan.wake ? <Marker kind="wake" at={plan.wake} /> : null}
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{emptyLabel}</Text>
              {!preview ? (
                <Pressable accessibilityRole="button" onPress={startPlanning}>
                  <Text style={t.action}>Start planning</Text>
                </Pressable>
              ) : null}
            </View>
            <Marker kind="bed" at={plan.bed} />
          </>
        ) : (
          <>
            {earlier.length ? <EarlierSummary blocks={earlier} open={earlierOpen} onToggle={() => setEarlierOpen(!earlierOpen)} /> : null}
            {earlierOpen && earlier.map((b) => <Task key={'past-' + b.id} block={b} past onTick={tick && (() => tick(b.id))} />)}
            {rows.map((r) => (
              <DayRow key={r.key} row={r} onTick={tick} />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function DayRow({ row: r, onTick }: { row: Row; onTick?: (id: string) => void }) {
  switch (r.kind) {
    case 'wake':
    case 'bed':
      return <Marker kind={r.kind} at={r.at} line={r.kind === 'wake' ? 'below' : 'above'} />;
    case 'gap':
      return (
        <View style={t.row}>
          <Text style={t.time}>{formatClock(r.from)}</Text>
          <Rail>
            <Text style={t.small}>○</Text>
          </Rail>
          <Text style={[t.small, s.grow]}>{formatDuration(r.to - r.from)} free</Text>
        </View>
      );
    case 'now': {
      const free = formatDuration(r.until - r.at) + ' free';
      return (
        <View style={[t.row, s.active]}>
          <Text style={[t.time, t.accent]}>{formatClock(r.at)}</Text>
          <Rail>
            <Text style={t.small}>○</Text>
          </Rail>
          <View style={s.details}>
            <Text style={[t.small, t.accent]}>{free}</Text>
            <Progress value={r.progress} label={'Free until ' + formatClock(r.until)} text={free} />
          </View>
          <View style={t.handle} />
        </View>
      );
    }
    case 'block':
      return <Task block={r.block} current={r.current} progress={r.progress} left={r.left} onTick={onTick && (() => onTick(r.block.id))} />;
  }
}

type TaskProps = { block: Block; current?: boolean; progress?: number; left?: number; past?: boolean; onTick?: () => void };

/** A planned block. The current one turns lilac, counts down and shows its elapsed time. Kept-clear time can't be ticked. */
function Task({ block, current = false, progress = 0, left = 0, past = false, onTick }: TaskProps) {
  const clear = block.timing === 'clear';
  const accent = (current || clear) && t.accent;
  const length = formatDuration(block.end - block.start);
  const remaining = formatDuration(left) + ' left';
  return (
    <View style={[t.row, current && s.active, !clear && !past && t.task]}>
      <Text style={[t.time, accent]}>{formatClock(block.start)}</Text>
      <Rail>{clear ? <Text style={[t.small, accent]}>Ⅱ</Text> : <ChunkIconCircle block={block} />}</Rail>
      <View style={s.details}>
        <View style={s.mainline}>
          {clear ? (
            <Text style={[t.small, s.grow, accent]}>{length} kept clear</Text>
          ) : (
            <>
              <Text style={[t.name, accent, block.done && t.done]} numberOfLines={1}>
                {block.title}
              </Text>
              {past ? null : <Text style={[t.small, current && s.left]}>{current ? remaining : length}</Text>}
            </>
          )}
        </View>
        {current ? <Progress value={progress} label={block.title} text={clear ? length + ' kept clear' : remaining} /> : null}
      </View>
      {clear ? (
        <View style={t.handle}>
          <Lock color={colors.onDarkAccent} />
        </View>
      ) : (
        <CheckButton done={block.done} current={current} onPress={onTick} label={block.title} />
      )}
    </View>
  );
}

function Marker({ kind, at, line = 'none' }: { kind: 'wake' | 'bed'; at: number; line?: 'below' | 'above' | 'none' }) {
  return (
    <View style={t.row}>
      <Text style={t.time}>{formatClock(at)}</Text>
      <Rail line={line}>
        <DayMarker kind={kind} />
      </Rail>
    </View>
  );
}

function PreviewButton({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={s.pbtn}>
      <Text style={s.pbtnText}>{text}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  list: { paddingHorizontal: 18, flexGrow: 1 },
  grow: { flex: 1 },
  // Title (or free time) above its elapsed bar. The row's own minimum height stays put.
  details: { flex: 1, minWidth: 0, gap: 6 },
  mainline: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  active: { minHeight: 50 },
  left: { color: colors.onDarkAccent, fontFamily: fonts.semibold },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 21, color: '#fff' },
  preview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingBottom: 8 },
  previewTime: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onDarkAccent,
    minWidth: 56,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  pbtn: { backgroundColor: colors.track, borderRadius: 12, paddingHorizontal: 8, height: 26, justifyContent: 'center' },
  pbtnText: { fontFamily: fonts.semibold, fontSize: 12, color: '#fff' },
});
