import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Plan } from '../domain/planner.ts';
import type { Block } from '../domain/types.ts';
import { locked, moveLater } from '../domain/schedule.ts';
import { formatClock, formatDuration } from '../domain/time.ts';
import { buildDay } from '../domain/timeline.ts';
import { colors, fonts } from './theme.ts';
import { ChunkIconCircle, EarlierSummary } from './rows.tsx';
import { Lock, Moon, Sun } from './icons.tsx';

type Props = {
  header: ReactNode;
  day: Plan;
  now: number;
  emptyLabel: string;
  readOnly: boolean;
  save: (blocks: Block[]) => void;
  undo?: () => void;
};
export function Planning({ header, day, now, emptyLabel, readOnly, save, undo }: Props) {
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState<string | null>(null);
  const { bottom } = useSafeAreaInsets();
  const { earlier, rows } = buildDay(day, now);
  const moved = later ? moveLater(day, later, now) : null;
  const target = moved?.find((b) => b.id === later);
  return (
    <View style={s.root}>
      <StatusBar style="light" />
      {header}
      <ScrollView contentContainerStyle={s.list}>
        {earlier.length ? <EarlierSummary blocks={earlier} open={open} onToggle={() => setOpen(!open)} dark /> : null}
        {open &&
          earlier.map((b) => (
            <View style={s.row} key={b.id}>
              <Text style={s.time}>{formatClock(b.start)}</Text>
              <ChunkIconCircle block={b} />
              <Text numberOfLines={1} style={[s.name, b.done && s.done]}>
                {b.title}
              </Text>
              {!locked(b) && !b.done ? (
                <Pressable accessibilityRole="button" disabled={readOnly} onPress={() => setLater(b.id)}>
                  <Text style={s.action}>Later</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        {!day.blocks.length ? (
          <Text style={s.empty}>{emptyLabel}</Text>
        ) : (
          rows.map((r) => {
            if (r.kind === 'label' || r.kind === 'spacer') return null;
            const at = r.kind === 'block' ? r.block.start : r.kind === 'gap' ? r.from : r.at;
            const block = r.kind === 'block' ? r.block : null;
            const active = block && (block.timing === 'clear' || block.start <= now);
            const accent = active && { color: colors.onDarkAccent };
            const gap = r.kind === 'gap' ? r.to - at : r.kind === 'now' ? r.until - at : null;
            return (
              <View key={r.key} style={[s.row, block && block.timing !== 'clear' && s.task]}>
                <Text style={[s.time, accent]}>{formatClock(at)}</Text>
                <View style={s.axis}>
                  <View style={s.line} />
                  {block && block.timing !== 'clear' ? (
                    <ChunkIconCircle block={block} />
                  ) : r.kind === 'wake' ? (
                    <View style={[s.marker, { backgroundColor: '#FDEBD3' }]}>
                      <Sun />
                    </View>
                  ) : r.kind === 'bed' ? (
                    <View style={[s.marker, { backgroundColor: '#E6E2F7' }]}>
                      <Moon />
                    </View>
                  ) : (
                    <Text style={[s.small, accent]}>{block ? 'Ⅱ' : '○'}</Text>
                  )}
                </View>
                {block ? (
                  <>
                    {block.timing === 'clear' ? (
                      <Text style={[s.small, s.grow, accent]}>{formatDuration(block.end - at)} kept clear</Text>
                    ) : (
                      <>
                        <Text style={[s.name, accent]} numberOfLines={1}>
                          {block.title}
                        </Text>
                        <Text style={s.small}>{formatDuration(block.end - at)}</Text>
                      </>
                    )}
                    <View style={s.handle}>{locked(block) ? <Lock color={colors.onDarkAccent} /> : null}</View>
                  </>
                ) : gap ? (
                  <Text style={s.small}>{formatDuration(gap)} free</Text>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: bottom + 6 }]}>
        {later ? (
          <>
            <Text style={s.small}>
              {target ? target.title + ' · ' + formatClock(target.start) + '–' + formatClock(target.end) : 'No room left today'}
            </Text>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Pressable onPress={() => setLater(null)}>
                <Text style={s.action}>Cancel</Text>
              </Pressable>
              {moved ? (
                <Pressable
                  disabled={readOnly}
                  onPress={() => {
                    save(moved);
                    setLater(null);
                  }}
                >
                  <Text style={s.action}>Apply changes</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : (
          <Pressable accessibilityRole="button" disabled={!undo || readOnly} onPress={undo}>
            <Text style={[s.action, !undo && s.disabled]}>↶ Undo</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  root: { backgroundColor: '#000', flex: 1 },
  list: { paddingHorizontal: 18, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  task: { minHeight: 60 },
  time: { width: 46, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13, color: '#C5C1CB', fontVariant: ['tabular-nums'] },
  marker: { width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  axis: { width: 28, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center' },
  line: { position: 'absolute', width: 1, top: 0, bottom: 0, backgroundColor: '#484551' },
  name: { flex: 1, color: '#FFF', fontSize: 16, fontFamily: fonts.semibold },
  done: { textDecorationLine: 'line-through', color: '#AAA5B5' },
  small: { color: '#AAA5B5', fontSize: 14, fontFamily: fonts.medium, backgroundColor: '#000' },
  grow: { flex: 1 },
  handle: { width: 24, alignItems: 'center' },
  action: { fontSize: 15, fontFamily: fonts.bold, color: colors.onDarkAccent, paddingVertical: 12 },
  disabled: { opacity: 0.38 },
  empty: { margin: 'auto', fontSize: 21, fontFamily: fonts.bold, color: '#fff' },
  footer: { borderTopWidth: 1, borderColor: '#34313D', paddingHorizontal: 20, paddingTop: 6 },
});
