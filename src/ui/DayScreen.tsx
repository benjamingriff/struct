import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { laterToday, navigateDay, previewTime, shownDay, toggleBlock } from '../domain/day.ts';
import { colorAtY, isDark, skyAt, skyGradient, skyText } from '../domain/sky.ts';
import { buildDay } from '../domain/timeline.ts';
import { formatClock, formatDayTitle, type Minutes } from '../domain/time.ts';
import { useDay } from './useDay.ts';
import { colors, fonts } from './theme.ts';
import { Chevron, Person, Plus } from './icons.tsx';
import { BlockCard, DayMarker, EarlierRow, EarlierSummary, GapRow, NowRow, TimeLabel } from './rows.tsx';

const LIST_TOP = 4;
const ROW_GAP = 3;

/** One entry in the scrolling list. `at` (time of day) colours the gradient behind it. */
type Item = { key: string; at?: Minutes; fill?: boolean; node: ReactNode };

const comingSoon = (what: string) => () => Alert.alert('Not built yet', `${what} comes in a later version.`);

/**
 * The Day view: header with day navigation, then the day from now to bedtime over a
 * time-of-day gradient. Long-press the date to preview other times of day.
 */
export function DayScreen() {
  const insets = useSafeAreaInsets();
  const [day, setDay] = useDay();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [earlierOpen, setEarlierOpen] = useState(false);
  const { plan, now, isToday } = useMemo(() => shownDay(day), [day]);
  const view = useMemo(() => buildDay(plan, now), [plan, now]);

  const navigate = (step: -1 | 0 | 1) => {
    setPreviewOpen(false);
    setDay((state) => navigateDay(state, step));
  };
  const nudge = (delta: Minutes | null) => setDay((state) => previewTime(state, delta));
  const tick = useCallback((id: string) => setDay((state) => toggleBlock(state, id)), [setDay]);
  const later = useCallback(
    (id: string) => {
      const next = laterToday(day, id);
      if (!next) return Alert.alert('No room left today', 'There is no free slot long enough before bedtime.');
      setDay(next);
    },
    [day, setDay],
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
            key: `earlier-block-${b.id}`,
            at: (b.start + b.end) / 2,
            node: <EarlierRow block={b} onTick={() => tick(b.id)} onLater={isToday ? () => later(b.id) : undefined} />,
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
            node: <BlockCard block={r.block} current={r.current} progress={r.progress} left={r.left} onTick={() => tick(r.block.id)} />,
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
  }, [view, earlierOpen, now, plan.wake, tick, later, isToday]);

  const [dateY, setDateY] = useState(0);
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
  const dateColor = skyText(colorAtY(gradient.stops, dateY), colors.ink, '#FFFFFF');
  const statusDark = isDark(colorAtY(gradient.stops, insets.top / 2));

  return (
    <View style={styles.root} onLayout={(e) => setScreenH(e.nativeEvent.layout.height)}>
      <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} />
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
        <View
          style={styles.hrow}
          onLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            setDateY(y + height / 2);
          }}
        >
          <CircleButton onPress={() => navigate(-1)} label="Previous day">
            <Chevron color={colors.ink} dir="left" />
          </CircleButton>
          <Pressable
            onPress={() => navigate(0)}
            onLongPress={() => {
              // Closing the preview goes back to the real time.
              if (previewOpen) nudge(null);
              setPreviewOpen(!previewOpen);
            }}
            style={styles.dateWrap}
            accessibilityHint="Tap for today. Long-press to preview other times of day."
          >
            <Text style={[styles.date, { color: dateColor }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatDayTitle(plan.date)}
            </Text>
          </Pressable>
          <CircleButton onPress={() => navigate(1)} label="Next day">
            <Chevron color={colors.ink} dir="right" />
          </CircleButton>
        </View>
        {previewOpen && isToday ? (
          <View style={styles.preview}>
            <PreviewButton text="−1h" onPress={() => nudge(-60)} />
            <PreviewButton text="−15m" onPress={() => nudge(-15)} />
            <Text style={styles.previewTime}>{formatClock(now)}</Text>
            <PreviewButton text="+15m" onPress={() => nudge(15)} />
            <PreviewButton text="+1h" onPress={() => nudge(60)} />
            <PreviewButton text="Live" onPress={() => nudge(null)} on={day.preview === null} />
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
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: LIST_TOP, gap: ROW_GAP },
  fill: { flex: 1 },
});
