import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { emptyDay, sampleDay, sampleDone } from '../domain/sample.ts';
import { colorAtY, isDark, skyAt, type Stop } from '../domain/sky.ts';
import { buildDay, moveLater } from '../domain/timeline.ts';
import { formatClock, formatDayTitle, minutesOf, type Minutes } from '../domain/time.ts';
import type { DayPlan } from '../domain/types.ts';
import { colors, fonts } from './theme.ts';
import { Chevron, Person, Plus } from './icons.tsx';
import { BlockCard, DayMarker, EarlierRow, EarlierSummary, GapRow, NowRow, TimeLabel } from './rows.tsx';

const DAY_END = 24 * 60;

/** One entry in the scrolling list. `at` (time of day) colours the gradient behind it. */
type Item = { key: string; at?: Minutes; fill?: boolean; node: ReactNode };

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const comingSoon = (what: string) => () => Alert.alert('Not built yet', `${what} comes in a later version.`);

/** Current time of day in minutes, refreshed every 15 seconds. */
function useLiveMinutes(): Minutes {
  const [now, setNow] = useState(() => minutesOf(new Date()));
  useEffect(() => {
    const id = setInterval(() => setNow(minutesOf(new Date())), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * The Day view: header with day navigation, then the day from now to bedtime over a
 * time-of-day gradient. Long-press the date to preview other times of day.
 */
export function DayScreen() {
  const insets = useSafeAreaInsets();
  const live = useLiveMinutes();
  const [today] = useState(() => addDays(new Date(), 0));
  const [plans, setPlans] = useState<Record<string, DayPlan>>(() => ({ [dayKey(today)]: sampleDay(today, minutesOf(new Date())) }));
  const [dayOffset, setDayOffset] = useState(0);
  const [preview, setPreview] = useState<Minutes | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [earlierOpen, setEarlierOpen] = useState(false);
  // Ticks the user made. Unticked sample blocks follow sampleDone at the shown time, so
  // previewing another time of day shows sensible done states.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});

  // Past days show as fully over, future days as not started.
  const now = dayOffset < 0 ? DAY_END : dayOffset > 0 ? -1 : (preview ?? live);
  const plan = useMemo(() => {
    const date = addDays(today, dayOffset);
    const stored = plans[dayKey(date)] ?? emptyDay(date);
    return { ...stored, blocks: stored.blocks.map((b) => ({ ...b, done: ticks[b.id] ?? sampleDone(b, now) })) };
  }, [today, dayOffset, plans, ticks, now]);
  const view = useMemo(() => buildDay(plan, now), [plan, now]);

  const updatePlan = useCallback(
    (fn: (p: DayPlan) => DayPlan) =>
      setPlans((all) => {
        const d = addDays(today, dayOffset);
        const k = dayKey(d);
        return { ...all, [k]: fn(all[k] ?? emptyDay(d)) };
      }),
    [today, dayOffset],
  );
  const tick = useCallback(
    (id: string) => {
      const block = plan.blocks.find((b) => b.id === id);
      if (block) setTicks((t) => ({ ...t, [id]: !block.done }));
    },
    [plan],
  );
  const later = useCallback(
    (id: string) => {
      const blocks = moveLater(plan, id, now);
      if (!blocks) return Alert.alert('No room left today', 'There is no free slot long enough before bedtime.');
      updatePlan((p) => ({ ...p, blocks }));
      setTicks(({ [id]: _, ...rest }) => rest);
    },
    [plan, now, updatePlan],
  );

  // Flatten the earlier section and the rest of the day into one list.
  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    if (view.earlier.length) {
      out.push({
        key: 'earlier',
        at: earlierOpen ? view.earlier[0].start : Math.max(now, plan.wake),
        node: <EarlierSummary blocks={view.earlier} open={earlierOpen} onToggle={() => setEarlierOpen((o) => !o)} />,
      });
      if (earlierOpen) {
        for (const b of view.earlier) {
          out.push({
            key: `earlier-${b.id}`,
            at: (b.start + b.end) / 2,
            node: <EarlierRow block={b} onTick={() => tick(b.id)} onLater={dayOffset === 0 ? () => later(b.id) : undefined} />,
          });
        }
      }
      out.push({ key: 'earlier-space', node: <View style={{ height: 7 }} /> });
    }
    for (const r of view.rows) {
      const dark = 'at' in r && isDark(skyAt(r.at));
      switch (r.kind) {
        case 'wake':
        case 'bed':
          out.push({ key: r.key, at: r.at, node: <DayMarker kind={r.kind} at={r.at} dark={dark} /> });
          break;
        case 'label':
          out.push({ key: r.key, at: r.at, node: <TimeLabel at={r.at} current={r.current} dark={dark} /> });
          break;
        case 'block':
          out.push({
            key: r.key,
            at: r.at,
            node: <BlockCard block={r.block} current={r.current} progress={r.progress} left={r.left} onTick={() => tick(r.block.id)} />,
          });
          break;
        case 'gap':
          out.push({ key: r.key, at: r.at, fill: r.fill, node: <GapRow from={r.from} to={r.to} fill={r.fill} dark={dark} /> });
          break;
        case 'now':
          out.push({ key: r.key, at: r.at, node: <NowRow at={r.at} until={r.until} dark={dark} /> });
          break;
        case 'spacer':
          out.push({ key: r.key, fill: true, node: null });
          break;
      }
    }
    return out;
  }, [view, earlierOpen, now, plan.wake, tick, later, dayOffset]);

  // Measured item centres in scroll-content coordinates.
  const [centres, setCentres] = useState(() => new Map<string, number>());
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
            const { y, height } = e.nativeEvent.layout;
            const centre = y + height / 2;
            setCentres((prev) => (prev.get(it.key) === centre ? prev : new Map(prev).set(it.key, centre)));
          }}
        >
          {it.node}
        </View>
      )),
    [items],
  );

  // One gradient behind header and list. Each item's centre takes its time's sky colour;
  // above the first item the sky runs back an hour so the header is part of the sweep.
  // Sorted by y because a reused key can briefly keep a stale position after a re-layout,
  // and the native gradient needs ascending locations.
  const anchors: (Stop & { at: Minutes })[] = [];
  for (const it of items) {
    const centre = centres.get(it.key);
    if (it.at !== undefined && centre !== undefined) {
      anchors.push({ y: headerH + centre - scrollY, color: skyAt(it.at), at: it.at });
    }
  }
  anchors.sort((a, b) => a.y - b.y);
  const stops: Stop[] = anchors;
  if (anchors.length && anchors[0].y > 0) stops.unshift({ y: 0, color: skyAt(anchors[0].at - 60) });
  // Paint the stops that fall on screen exactly, with the colours at the two screen edges.
  const fallback = skyAt(Math.max(now, plan.wake));
  const inside = stops.filter((st) => st.y > 0 && st.y < screenH);
  const gradientColors = (stops.length
    ? [colorAtY(stops, 0), ...inside.map((st) => st.color), colorAtY(stops, screenH)]
    : [fallback, fallback]) as unknown as readonly [string, string, ...string[]];
  const gradientLocations = (stops.length ? [0, ...inside.map((st) => st.y / screenH), 1] : [0, 1]) as unknown as readonly [
    number,
    number,
    ...number[],
  ];
  const headerDark = isDark(stops.length ? colorAtY(stops, headerH * 0.6) : fallback);
  const statusDark = isDark(stops.length ? colorAtY(stops, insets.top / 2) : fallback);

  const nudge = (d: Minutes) => setPreview((p) => Math.min(DAY_END - 1, Math.max(0, (p ?? live) + d)));

  return (
    <View style={styles.root} onLayout={(e) => setScreenH(e.nativeEvent.layout.height)}>
      <LinearGradient colors={gradientColors} locations={gradientLocations} style={StyleSheet.absoluteFill} />
      <StatusBar style={statusDark ? 'light' : 'dark'} />

      <View style={[styles.header, { paddingTop: insets.top + 6 }]} onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
        <View style={styles.hrow}>
          <CircleButton onPress={comingSoon('Your account')} label="Account">
            <Person color={colors.ink} />
          </CircleButton>
          <View style={styles.toggle}>
            <View style={[styles.seg, styles.segOn]}>
              <Text style={styles.segOnText}>Day</Text>
            </View>
            <Pressable style={styles.seg} onPress={comingSoon('The week view')}>
              <Text style={styles.segText}>Week</Text>
            </Pressable>
          </View>
          <CircleButton dark onPress={comingSoon('Adding chunks')} label="Add chunk">
            <Plus color="#fff" />
          </CircleButton>
        </View>
        <View style={styles.hrow}>
          <CircleButton onPress={() => setDayOffset((d) => d - 1)} label="Previous day">
            <Chevron color={colors.ink} dir="left" />
          </CircleButton>
          <Pressable
            onPress={() => setDayOffset(0)}
            onLongPress={() => {
              // Closing the preview goes back to the real time.
              if (previewOpen) setPreview(null);
              setPreviewOpen(!previewOpen);
            }}
            style={styles.dateWrap}
            accessibilityHint="Tap for today. Long-press to preview other times of day."
          >
            <Text style={[styles.date, headerDark && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatDayTitle(plan.date)}
            </Text>
          </Pressable>
          <CircleButton onPress={() => setDayOffset((d) => d + 1)} label="Next day">
            <Chevron color={colors.ink} dir="right" />
          </CircleButton>
        </View>
        {previewOpen && dayOffset === 0 ? (
          <View style={styles.preview}>
            <PreviewButton text="−1h" onPress={() => nudge(-60)} />
            <PreviewButton text="−15m" onPress={() => nudge(-15)} />
            <Text style={styles.previewTime}>{formatClock(now)}</Text>
            <PreviewButton text="+15m" onPress={() => nudge(15)} />
            <PreviewButton text="+1h" onPress={() => nudge(60)} />
            <PreviewButton text="Live" onPress={() => setPreview(null)} on={preview === null} />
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

function CircleButton({ children, onPress, dark, label }: { children: ReactNode; onPress: () => void; dark?: boolean; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.circle, dark && styles.circleDark]}>
      {children}
    </Pressable>
  );
}

function PreviewButton({ text, onPress, on }: { text: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.pbtn, on && styles.pbtnOn]}>
      <Text style={[styles.pbtnText, on && { color: '#fff' }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.flat },
  header: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  hrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  circle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.ink,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  circleDark: { backgroundColor: colors.ink },
  toggle: { flexDirection: 'row', padding: 3, borderRadius: 18, backgroundColor: colors.chip },
  seg: { width: 72, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: '#fff', shadowColor: colors.ink, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  segOnText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  dateWrap: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  date: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.ink, letterSpacing: -0.26 },
  preview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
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
  pbtn: { backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 12, paddingHorizontal: 9, height: 26, justifyContent: 'center' },
  pbtnOn: { backgroundColor: colors.accent },
  pbtnText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4, gap: 3 },
  fill: { flex: 1 },
});
