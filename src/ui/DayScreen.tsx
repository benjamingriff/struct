import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nudge, type Preview } from '../domain/day.ts';
import { colorAtY, isDark, skyAt, skyGradient, skyText } from '../domain/sky.ts';
import { buildDay } from '../domain/timeline.ts';
import { formatClock, formatDuration } from '../domain/time.ts';
import type { DayPlan } from '../domain/types.ts';
import { colors, fonts } from './theme.ts';

import { BlockCard, DayMarker, EarlierRow, EarlierSummary, GapRow, NowRow, TimeLabel } from './rows.tsx';

const LIST_TOP = 4;
const ROW_GAP = 3;

/** One entry in the scrolling list. `at` (time of day) colours the gradient behind it. */
type Item = { key: string; at?: number; fill?: boolean; node: ReactNode };

type Props = {
  header: (color: string) => ReactNode;
  plan: DayPlan;
  now: number;
  onTick: (id: string) => void;
  readOnly: boolean;
  preview: Preview | null;
  setPreview: (preview: Preview | null) => void;
  emptyLabel: string;
  startPlanning: () => void;
};
export function DayScreen({ header, plan, now, onTick, readOnly, preview, setPreview, emptyLabel, startPlanning }: Props) {
  const insets = useSafeAreaInsets();
  const [earlierOpen, setEarlierOpen] = useState(false);

  const tick = readOnly ? undefined : onTick;
  // Flatten the earlier section and the rest of the day into one list.
  const items = useMemo<Item[]>(() => {
    const view = buildDay(plan, now);
    const out: Item[] = [];
    if (!plan.blocks.length) {
      return [
        { key: 'wake', at: plan.wake, node: <DayMarker kind="wake" at={plan.wake} sky={skyAt(plan.wake)} /> },
        {
          key: 'empty',
          at: 740,
          fill: true,
          node: (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>{emptyLabel}</Text>
              {!preview ? (
                <Pressable accessibilityRole="button" onPress={startPlanning}>
                  <Text style={styles.start}>Start planning</Text>
                </Pressable>
              ) : null}
            </View>
          ),
        },
        { key: 'bed', at: plan.bed, node: <DayMarker kind="bed" at={plan.bed} sky={skyAt(plan.bed)} /> },
      ] satisfies Item[];
    }
    if (view.earlier.length) {
      out.push({
        key: 'earlier',
        at: earlierOpen ? view.earlier[0].start : Math.max(now, plan.wake),
        node: <EarlierSummary blocks={view.earlier} open={earlierOpen} onToggle={() => setEarlierOpen((o) => !o)} />,
      });
      if (earlierOpen) {
        for (const b of view.earlier) {
          out.push({
            key: `earlier-block-${b.id}`,
            at: (b.start + b.end) / 2,
            node: <EarlierRow block={b} onTick={tick ? () => tick(b.id) : undefined} />,
          });
        }
      }
      out.push({ key: 'earlier-space', node: <View style={{ height: 7 }} /> });
    }
    for (const r of view.rows) {
      const sky = 'at' in r ? skyAt(r.at) : '';
      switch (r.kind) {
        case 'wake':
        case 'bed':
          out.push({ key: r.key, at: r.at, node: <DayMarker kind={r.kind} at={r.at} sky={sky} /> });
          break;
        case 'label':
          out.push({ key: r.key, at: r.at, node: <TimeLabel at={r.at} current={r.current} sky={sky} /> });
          break;
        case 'block':
          out.push({
            key: r.key,
            at: r.at,
            node:
              r.block.timing === 'clear' ? (
                <Text style={[styles.clear, { color: skyText(sky, colors.ink2, colors.onDark) }]}>
                  {formatDuration(r.block.end - r.block.start)} kept clear
                </Text>
              ) : (
                <BlockCard
                  block={r.block}
                  current={r.current}
                  progress={r.progress}
                  left={r.left}
                  onTick={tick ? () => tick(r.block.id) : undefined}
                />
              ),
          });
          break;
        case 'gap':
          out.push({ key: r.key, at: r.at, fill: r.fill, node: <GapRow from={r.from} to={r.to} fill={r.fill} sky={sky} /> });
          break;
        case 'now':
          out.push({ key: r.key, at: r.at, node: <NowRow at={r.at} until={r.until} sky={sky} /> });
          break;
        case 'spacer':
          out.push({ key: r.key, fill: true, node: null });
          break;
      }
    }
    return out;
  }, [plan, now, preview, earlierOpen, tick, emptyLabel, startPlanning]);

  const [heights, setHeights] = useState(() => new Map<string, number>());
  const [headerH, setHeaderH] = useState(0);
  const [screenH, setScreenH] = useState(0);
  const [scrollY, setScrollY] = useState(0);

  const list = useMemo(
    () =>
      items.map((it) => (
        <View
          key={it.key}
          style={it.fill ? styles.fill : undefined}
          onLayout={(e: LayoutChangeEvent) => {
            const { height } = e.nativeEvent.layout;
            setHeights((prev) => (prev.get(it.key) === height ? prev : new Map(prev).set(it.key, height)));
          }}
        >
          {it.node}
        </View>
      )),
    [items],
  );

  const gradient = skyGradient(items, heights, {
    top: headerH + LIST_TOP - scrollY,
    gap: ROW_GAP,
    height: screenH,
    fallback: Math.max(now, plan.wake),
  });
  const dateColor = skyText(colorAtY(gradient.stops, headerH / 2), colors.ink, '#FFFFFF');
  const statusDark = isDark(colorAtY(gradient.stops, insets.top / 2));

  return (
    <View style={styles.root} onLayout={(e) => setScreenH(e.nativeEvent.layout.height)}>
      <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} />
      <StatusBar style={statusDark ? 'light' : 'dark'} />

      <View onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
        {header(dateColor)}
        {preview ? (
          <View style={styles.preview}>
            {[-60, -15, 15, 60].map((delta) => (
              <PreviewButton
                key={delta}
                text={(delta < 0 ? '−' : '+') + formatDuration(Math.abs(delta))}
                onPress={() => setPreview(nudge(preview, delta))}
              />
            ))}
            <Text style={styles.previewTime}>{formatClock(now)}</Text>
            <PreviewButton text="Live" onPress={() => setPreview(null)} />
          </View>
        ) : null}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        {list}
      </ScrollView>
    </View>
  );
}

function PreviewButton({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.pbtn}>
      <Text style={styles.pbtnText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.flat },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontFamily: fonts.bold, fontSize: 21, color: colors.ink },
  start: { fontFamily: fonts.bold, color: colors.accent, fontSize: 16, padding: 12 },
  clear: { fontFamily: fonts.semibold, fontSize: 14, padding: 8 },
  preview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingBottom: 8 },
  // Sits on its own light pill so it reads on any part of the sky.
  previewTime: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.ink,
    minWidth: 56,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 12,
    overflow: 'hidden',
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  pbtn: { backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 12, paddingHorizontal: 6, height: 26, justifyContent: 'center' },
  pbtnText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: LIST_TOP, gap: ROW_GAP },
  fill: { flex: 1 },
});
