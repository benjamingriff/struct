import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import type { Account } from '../auth/account.ts';
import type { PersonalPlanner, Planner } from '../data/days.ts';
import { PlannerError, type mobilePlanner } from '../data/planner.ts';
import { prepareCopy, sendCopy, type PreparedCopy } from '../data/transfer.ts';
import { dateKey } from '../domain/day.ts';
import { chunk, type Chunk, type Preferences } from '../domain/planner.ts';
import { DAY_END } from '../domain/schedule.ts';
import { formatDuration, formatPaddedClock, parseClock } from '../domain/time.ts';
import type { ImportResult } from '../domain/transfer.ts';
import type { ChunkIcon } from '../domain/types.ts';
import { LineIcon } from './icons.tsx';
import { ChunkIconCircle, DayMarker } from './rows.tsx';
import { colors, fonts } from './theme.ts';

export type SettingsScreen = 'root' | 'wake' | 'bed' | 'chunks' | 'chunk' | 'account' | 'agent' | 'copy';

type Props = {
  screen: SettingsScreen;
  /** Move to another screen, or null to close settings. */
  go: (screen: SettingsScreen | null) => void;
  account: Account;
  /** A host supplied the connection, so this build's own sign-in is off. */
  injected: boolean;
  /** The planner on screen: the device's personal planner or the signed-in account. */
  planner: Planner;
  /** The device's own planner, only ever read here, as the source of a copy. */
  personal: Pick<PersonalPlanner, 'saved'>;
  /** The signed-in account's planner, the only target for a copy. Null when no account is signed in. */
  remote: Pick<ReturnType<typeof mobilePlanner>, 'importLocal'> | null;
  /** Reload the visible day after a change that can affect it. */
  changed: () => void;
};

// Set while a save, delete or copy runs, so the panel can't be dismissed and reopened onto stale values.
const Hold = createContext<(held: boolean) => void>(() => {});

/** The dimmed bottom panel settings sit in. Kept outside the per-account content so signing in never re-presents it. */
export function SettingsPanel({ close, children }: { close: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [held, setHeld] = useState(false);
  const dismiss = () => {
    if (!held) close();
  };
  return (
    <Modal transparent onRequestClose={dismiss}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.veil}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
        <View style={[s.panel, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <Hold.Provider value={setHeld}>{children}</Hold.Provider>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Settings for whichever planner is on screen, plus the optional account. Mount one per account (key it by account)
 * so loaded values, drafts and a copy preview never outlive the account they were read for.
 */
export function Settings({ screen, go, account, injected, planner, personal, remote, changed }: Props) {
  const [prefs, setPrefs] = useState<Preferences | null>();
  const [library, setLibrary] = useState<Chunk[] | null>();
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<{ chunk: Chunk; isNew: boolean } | null>(null);
  const [copied, setCopied] = useState<ImportResult | null>(null);
  // undefined while loading, null when loading failed.
  useEffect(() => {
    let live = true;
    planner.preferences().then(
      (value) => live && setPrefs(value),
      () => live && setPrefs(null),
    );
    planner.chunks().then(
      (value) => live && setLibrary(value),
      () => live && setLibrary(null),
    );
    return () => {
      live = false;
    };
  }, [planner, attempt]);
  const reload = () => {
    setPrefs(undefined);
    setLibrary(undefined);
    setAttempt((n) => n + 1);
  };
  // After a chunk change. A failed refresh shows as a load failure, never as a failed save.
  const refreshes = useRef(0);
  const refreshLibrary = () => {
    const mine = ++refreshes.current;
    const apply = (value: Chunk[] | null) => mine === refreshes.current && setLibrary(value);
    void planner.chunks().then(apply, () => apply(null));
  };
  const signedIn = account.status === 'signedIn' ? account : null;

  if ((screen === 'wake' || screen === 'bed') && prefs)
    return (
      <TimeScreen
        kind={screen}
        prefs={prefs}
        back={() => go('root')}
        save={async (next) => {
          setPrefs(await planner.savePreferences(next));
          changed();
        }}
      />
    );
  if (screen === 'chunk' && editing)
    return (
      <ChunkScreen
        draft={editing.chunk}
        isNew={editing.isNew}
        back={() => go('chunks')}
        save={async (value) => {
          await planner.saveChunk(value);
          refreshLibrary();
        }}
        remove={async () => {
          await planner.deleteChunk(editing.chunk.id);
          refreshLibrary();
        }}
      />
    );
  if ((screen === 'chunks' || screen === 'chunk') && library) {
    const edit = (value: Chunk, isNew = false) => {
      setEditing({ chunk: value, isNew });
      go('chunk');
    };
    const add = () => edit({ id: newId(), title: '', icon: 'star', duration: 30 }, true);
    return (
      <>
        <TitleBar back={() => go('root')} title="Reusable chunks" action={<Link onPress={add}>+ New</Link>} />
        <ScrollView keyboardShouldPersistTaps="handled">
          {library.map((c) => (
            <Row
              key={c.id}
              icon={<ChunkIconCircle block={c} />}
              label={c.title}
              value={formatDuration(c.duration)}
              onPress={() => edit(c)}
            />
          ))}
          {!library.length ? <Text style={s.p}>No saved chunks</Text> : null}
        </ScrollView>
      </>
    );
  }
  if (screen === 'copy' && signedIn && remote)
    return (
      <CopyScreen
        userId={signedIn.user.id}
        personal={personal}
        remote={remote}
        back={() => go('account')}
        copied={(result) => {
          setCopied(result);
          reload();
          changed();
        }}
      />
    );
  if (screen === 'agent' && signedIn) return <AgentScreen url={signedIn.connection.baseUrl + '/mcp'} back={() => go('account')} />;
  if (screen === 'account' || screen === 'copy' || screen === 'agent')
    return <AccountScreen account={account} injected={injected} copied={copied} go={go} />;

  // Root, and the fallback while a sub-screen's data is unavailable.
  const failed = prefs === null || library === null;
  const row = accountRow(account);
  return (
    <>
      <TitleBar back={() => go(null)} backLabel="Done" title="Settings" />
      <ScrollView>
        {failed ? (
          <>
            <Text style={s.p}>Could not load your wake, bed and chunk settings.</Text>
            <Link onPress={reload}>Try again</Link>
          </>
        ) : null}
        <Row
          icon={<DayMarker kind="wake" />}
          label="Wake up"
          value={prefs ? formatPaddedClock(prefs.wake) : pending(prefs)}
          accent
          onPress={prefs ? () => go('wake') : undefined}
        />
        <Row
          icon={<DayMarker kind="bed" />}
          label="Bedtime"
          value={prefs ? formatPaddedClock(prefs.bed) : pending(prefs)}
          accent
          onPress={prefs ? () => go('bed') : undefined}
        />
        <View style={s.group}>
          <Row
            icon={<LineIcon name="library" color={symbolColor} />}
            label="Reusable chunks"
            value={library ? String(library.length) : pending(library)}
            onPress={library ? () => go('chunks') : undefined}
          />
          <Row icon={<LineIcon name="person" color={symbolColor} />} label={row.label} value={row.value} onPress={() => go('account')} />
        </View>
      </ScrollView>
    </>
  );
}

// An ellipsis while loading, nothing once loading failed.
const pending = (value: null | undefined) => (value === undefined ? '…' : undefined);

function accountRow(account: Account) {
  if (account.status === 'signedIn') return { label: 'Your account', value: 'Connected' };
  if (account.status === 'signedOut') return { label: 'Connect account', value: 'Optional' };
  return { label: 'Connect account', value: 'Unavailable' };
}

// Why Continue with Apple is off, in the person's terms.
function unavailableReason(account: Account, injected: boolean) {
  if (injected) return 'This app is using a planner connection from its host, so sign-in is off here.';
  if (account.status === 'unavailable') return 'Sign-in is not set up in this build, so your planner stays on this iPhone.';
  return null;
}

function AccountScreen({
  account,
  injected,
  copied,
  go,
}: {
  account: Account;
  injected: boolean;
  copied: ImportResult | null;
  go: Props['go'];
}) {
  if (account.status === 'signedIn') {
    const email = account.user.email;
    return (
      <>
        <TitleBar back={() => go('root')} title="Your account" />
        <ScrollView>
          <Text style={s.h2}>Connected</Text>
          <Text style={s.p}>
            Signed in with Apple{email ? ' as ' + email : ''}. Your account planner and this iPhone’s local planner are separate.
          </Text>
          <Row
            icon={<LineIcon name="cloud" color={symbolColor} />}
            label={copied ? 'Copied from iPhone' : 'Copy from this iPhone'}
            onPress={() => go('copy')}
          />
          {copied ? <Text style={[s.p, s.short]}>{copySummary(copied)}</Text> : null}
          <Row icon={<LineIcon name="library" color={symbolColor} />} label="Connect an agent" onPress={() => go('agent')} />
          <Link danger disabled={!!account.pending} onPress={() => void account.signOut()}>
            {account.pending === 'signOut' ? 'Signing out…' : 'Sign out'}
          </Link>
          {account.error ? <Text style={s.warn}>Could not sign out. Check your connection and try again.</Text> : null}
        </ScrollView>
      </>
    );
  }
  const reason = unavailableReason(account, injected);
  const signedOut = account.status === 'signedOut' ? account : null;
  return (
    <>
      <TitleBar back={() => go('root')} title="Connect account" />
      <ScrollView>
        <Text style={s.h2}>Plan with an agent</Text>
        <Text style={s.p}>
          Sign in to access your planner from another device or connect an AI agent. You choose what to copy from this phone.
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={!signedOut || !!signedOut.pending}
          onPress={() => void signedOut?.connect()}
          style={[s.apple, (!signedOut || !!signedOut.pending) && s.disabled]}
        >
          <Text style={s.appleText}>{signedOut?.pending === 'connect' ? 'Opening Apple…' : 'Continue with Apple'}</Text>
        </Pressable>
        {signedOut?.error ? <Text style={s.warn}>{connectError(signedOut.error)}</Text> : null}
        {reason ? <Text style={[s.p, s.tight]}>{reason}</Text> : null}
        {!injected ? <Link onPress={() => go('root')}>Keep using this iPhone</Link> : null}
      </ScrollView>
    </>
  );
}

function connectError(error: NonNullable<Extract<Account, { status: 'signedOut' }>['error']>) {
  if (error.code === 'missing_requirements')
    return `Your new account needs more details (${error.fields.join(', ')}) that this app can’t collect yet.`;
  return 'Sign-in didn’t finish. Check your connection and try again.';
}

/** Shows the exact copy before sending it, and sends that same value once confirmed. */
function CopyScreen({
  userId,
  personal,
  remote,
  back,
  copied,
}: {
  userId: string;
  personal: Props['personal'];
  remote: NonNullable<Props['remote']>;
  back: () => void;
  /** Runs for every committed copy, even after settings closed, so the account view always reloads. */
  copied: (result: ImportResult) => void;
}) {
  const [prepared, setPrepared] = useState<PreparedCopy | null>();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const live = useLive();
  // One snapshot of the device per visit, for the local date it was read on.
  const preview = useCallback(
    () =>
      prepareCopy(personal, userId, dateKey(new Date())).then(
        (value) => live.current && setPrepared(value),
        () => live.current && setPrepared(null),
      ),
    [personal, userId, live],
  );
  useEffect(() => {
    void preview();
  }, [preview]);
  const copy = prepared?.copy;
  const empty = !!copy && !copy.preferences && !copy.chunks.length && !copy.days.length;
  async function confirm() {
    if (!prepared || sending) return;
    setSending(true);
    setError(null);
    try {
      const result = await sendCopy(remote, prepared, { userId, today: dateKey(new Date()) });
      if (result) copied(result);
      if (!live.current) return;
      if (result) return back();
      // The local date moved on since the preview, so today's set of days is different.
      setPrepared(undefined);
      setError('The date changed, so the preview was refreshed. Check it and copy again.');
      await preview();
    } catch (e) {
      if (live.current) setError(problem(e, 'copy'));
    } finally {
      if (live.current) setSending(false);
    }
  }
  return (
    <>
      <TitleBar back={back} busy={sending} title="Copy from this iPhone" />
      <ScrollView>
        <Text style={s.p}>
          Copy today’s plan, upcoming days and reusable chunks into your account. Skip anything already saved there. Your local copy stays
          on this phone.
        </Text>
        {prepared === null ? <Text style={s.warn}>Could not read this iPhone’s planner.</Text> : null}
        {copy ? (
          <>
            <Row
              icon={<DayMarker kind="wake" />}
              label="Wake and bed"
              value={
                copy.preferences ? formatPaddedClock(copy.preferences.wake) + '–' + formatPaddedClock(copy.preferences.bed) : 'Not saved'
              }
            />
            <Row icon={<LineIcon name="library" color={symbolColor} />} label="Reusable chunks" value={String(copy.chunks.length)} />
            <Row icon={<LineIcon name="cloud" color={symbolColor} />} label="Today and later" value={plural(copy.days.length, 'day')} />
            {empty ? <Text style={[s.p, s.tight]}>Nothing saved on this iPhone yet.</Text> : null}
          </>
        ) : null}
        {error ? <Text style={s.warn}>{error}</Text> : null}
        <Link disabled={!copy || empty || sending} onPress={() => void confirm()}>
          {sending ? 'Copying…' : 'Copy to account'}
        </Link>
      </ScrollView>
    </>
  );
}

function AgentScreen({ url, back }: { url: string; back: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <TitleBar back={back} title="Connect an agent" />
      <ScrollView>
        <Text style={s.p}>Add the Struct MCP address in your agent’s connector settings, then sign in with the same account.</Text>
        {copied === null ? (
          <Link onPress={() => void Clipboard.setStringAsync(url).then(setCopied, () => setCopied(false))}>Copy MCP address</Link>
        ) : (
          <>
            <Text style={[s.p, s.tight]}>{copied ? 'Address copied' : 'Could not copy. Enter this address by hand.'}</Text>
            <Text selectable style={[s.p, s.tight, s.url]}>
              {url}
            </Text>
          </>
        )}
      </ScrollView>
    </>
  );
}

function TimeScreen({
  kind,
  prefs,
  save,
  back,
}: {
  kind: 'wake' | 'bed';
  prefs: Preferences;
  save: (next: Preferences) => Promise<void>;
  back: () => void;
}) {
  const [text, setText] = useState(formatPaddedClock(prefs[kind]));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const live = useLive();
  async function apply() {
    // A day can end at midnight, so bedtime alone accepts 24:00.
    const minutes = kind === 'bed' && /^24:?00$/.test(text.trim()) ? DAY_END : parseClock(text);
    const next = { ...prefs, [kind]: minutes };
    if (Number.isNaN(minutes)) return setError('Enter a 24-hour time like 06:30.');
    if (next.wake >= next.bed) return setError(kind === 'bed' ? 'Choose a bedtime after wake-up.' : 'Choose a wake-up before bedtime.');
    setSaving(true);
    try {
      await save(next);
      if (live.current) back();
    } catch (e) {
      if (!live.current) return;
      setError(problem(e, 'save'));
      setSaving(false);
    }
  }
  return (
    <>
      <TitleBar
        back={back}
        busy={saving}
        title={kind === 'wake' ? 'Wake up' : 'Bedtime'}
        action={
          <Link disabled={saving} onPress={() => void apply()}>
            Save
          </Link>
        }
      />
      <View style={s.stepper}>
        <DayMarker kind={kind} />
        <TextInput
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          accessibilityLabel={kind === 'wake' ? 'Wake-up time' : 'Bedtime'}
          keyboardType="numbers-and-punctuation"
          selectTextOnFocus
          maxLength={5}
          returnKeyType="done"
          onSubmitEditing={() => void apply()}
          style={s.time}
        />
      </View>
      <Text style={s.p}>Applies to new days. Saved plans keep their times.</Text>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={s.warn}>
          {error}
        </Text>
      ) : null}
    </>
  );
}

function ChunkScreen({
  draft,
  isNew,
  save,
  remove,
  back,
}: {
  draft: Chunk;
  isNew: boolean;
  save: (value: Chunk) => Promise<void>;
  remove: () => Promise<void>;
  back: () => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const [icon, setIcon] = useState<ChunkIcon>(draft.icon);
  const [duration, setDuration] = useState(draft.duration);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = useRef<ComponentRef<typeof TextInput>>(null);
  const live = useLive();
  async function run(action: () => Promise<void>, verb: 'save' | 'delete') {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (live.current) back();
    } catch (e) {
      if (!live.current) return;
      setError(problem(e, verb));
      setBusy(false);
    }
  }
  const apply = () => {
    const value = chunk.safeParse({ id: draft.id, title: title.trim(), icon, duration });
    if (!value.success) {
      setError('Enter a name.');
      return name.current?.focus();
    }
    void run(() => save(value.data), 'save');
  };
  const step = (delta: number) => setDuration(Math.max(5, Math.min(1440, duration + delta)));
  return (
    <>
      <TitleBar
        back={back}
        busy={busy}
        title={isNew ? 'New chunk' : 'Edit chunk'}
        action={
          <Link disabled={busy} onPress={apply}>
            Save
          </Link>
        }
      />
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={s.field}>
          <Text style={s.label}>Name</Text>
          <TextInput
            ref={name}
            value={title}
            onChangeText={setTitle}
            placeholder="Name"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Chunk name"
            maxLength={40}
            autoFocus={isNew}
            style={s.name}
          />
        </View>
        <View style={s.lineup}>
          {lineup.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={key}
              accessibilityState={{ selected: icon === key }}
              onPress={() => setIcon(key)}
              style={s.choice}
            >
              <View style={[s.ring, icon === key && s.picked]}>
                <ChunkIconCircle block={{ icon: key }} />
              </View>
            </Pressable>
          ))}
        </View>
        <View style={s.stepper}>
          <Pressable accessibilityRole="button" accessibilityLabel="Shorter" onPress={() => step(-5)} style={s.step}>
            <Text style={s.sign}>−</Text>
          </Pressable>
          <Text style={s.amount}>{formatDuration(duration)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Longer" onPress={() => step(5)} style={s.step}>
            <Text style={s.sign}>+</Text>
          </Pressable>
        </View>
        <Text style={s.p}>Scheduled blocks keep their original details.</Text>
        {error ? <Text style={s.warn}>{error}</Text> : null}
        {!isNew ? (
          <Link danger disabled={busy} onPress={() => void run(remove, 'delete')}>
            Delete chunk
          </Link>
        ) : null}
      </ScrollView>
    </>
  );
}

/** False once the screen unmounts, for example after an account change, so a late result never navigates. */
function useLive() {
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  return live;
}

function TitleBar({
  back,
  backLabel = 'Back',
  busy,
  title,
  action,
}: {
  back: () => void;
  backLabel?: string;
  /** Holds the screen and the panel while its save runs, so a late result never lands on another screen. */
  busy?: boolean;
  title: string;
  action?: ReactNode;
}) {
  const hold = useContext(Hold);
  useEffect(() => {
    if (!busy) return;
    hold(true);
    return () => hold(false);
  }, [busy, hold]);
  return (
    <View style={s.titlebar}>
      <View style={s.side}>
        <Link disabled={busy} onPress={back}>
          {backLabel}
        </Link>
      </View>
      <Text accessibilityRole="header" numberOfLines={1} style={s.title}>
        {title}
      </Text>
      <View style={[s.side, s.end]}>{action}</View>
    </View>
  );
}

function Link({ children, onPress, danger, disabled }: { children: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={s.link}>
      <Text style={[s.linkText, danger && s.danger, disabled && s.disabled]}>{children}</Text>
    </Pressable>
  );
}

/** A settings row. Without onPress it is a plain read-only line with no chevron. */
function Row({
  icon,
  label,
  value,
  accent,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  value?: string;
  accent?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={s.row}>
      <View style={s.symbol}>{icon}</View>
      <Text numberOfLines={1} style={s.copy}>
        {label}
      </Text>
      {value ? <Text style={[s.value, accent && s.accent]}>{value}</Text> : null}
      {onPress ? (
        <View style={s.chevron}>
          <LineIcon name="next" color="#827E8B" size={17} />
        </View>
      ) : null}
    </Pressable>
  );
}

function problem(e: unknown, verb: 'save' | 'delete' | 'copy') {
  if (e instanceof PlannerError && [401, 403].includes(e.status)) return 'Your session ended. Sign in again.';
  return `Could not ${verb}. Try again.`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (items: string[]) => (items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1) : items[0]);

/** "Copied 2 days and 3 chunks. Already in your account: 1 day." */
function copySummary(result: ImportResult) {
  const part = (state: 'copied' | 'skipped') =>
    [
      result.days[state].length && plural(result.days[state].length, 'day'),
      result.chunks[state].length && plural(result.chunks[state].length, 'chunk'),
      result.preferences === state && 'wake and bed',
    ].filter((x): x is string => !!x);
  const copied = part('copied'),
    skipped = part('skipped');
  return [
    copied.length ? `Copied ${list(copied)}.` : 'Nothing new copied.',
    skipped.length ? `Already in your account: ${list(skipped)}.` : '',
  ]
    .join(' ')
    .trim();
}

// Unique enough for one person's library and valid as a chunk ID.
const newId = () => 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

const lineup: ChunkIcon[] = ['laptop', 'bowl', 'mail', 'paw', 'pot', 'run', 'camera', 'video', 'star'];

const symbolColor = '#D0C6EE';

const s = StyleSheet.create({
  veil: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  panel: { maxHeight: '94%', backgroundColor: '#101013', borderTopWidth: 1, borderColor: '#38343D', paddingHorizontal: 20 },
  titlebar: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  side: { minWidth: 60, alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  title: { flexShrink: 1, color: '#fff', fontFamily: fonts.bold, fontSize: 17, textAlign: 'center' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.onDarkAccent, fontFamily: fonts.semibold, fontSize: 15 },
  danger: { color: '#FFADA7' },
  disabled: { opacity: 0.38 },
  row: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  symbol: { width: 28, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, color: '#fff', fontFamily: fonts.semibold, fontSize: 16 },
  value: { color: '#BDB8C8', fontFamily: fonts.medium, fontSize: 15, fontVariant: ['tabular-nums'] },
  accent: { color: colors.onDarkAccent },
  chevron: { marginLeft: -7 },
  group: { borderTopWidth: 1, borderColor: '#343139', marginTop: 8, paddingTop: 6 },
  h2: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: '#fff', marginTop: 6, marginBottom: 10 },
  p: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 21, color: '#B5B0BF', marginTop: 6, marginBottom: 16 },
  short: { marginTop: -3, marginBottom: 6, marginLeft: 40, fontSize: 13, lineHeight: 19 },
  tight: { fontSize: 13, lineHeight: 19, marginTop: 0, marginBottom: 10 },
  url: { color: '#fff' },
  warn: { color: '#FFB69F', fontSize: 14, fontFamily: fonts.medium, marginBottom: 10 },
  apple: {
    minHeight: 50,
    borderRadius: 9,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    marginBottom: 12,
  },
  appleText: { color: '#000', fontFamily: fonts.semibold, fontSize: 17 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, paddingVertical: 26 },
  time: { width: 142, color: '#fff', fontFamily: fonts.semibold, fontSize: 22, fontVariant: ['tabular-nums'], paddingVertical: 6 },
  step: { width: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  sign: { fontSize: 24, color: colors.onDarkAccent, fontFamily: fonts.semibold },
  amount: { fontSize: 24, color: '#fff', fontFamily: fonts.bold, minWidth: 68, textAlign: 'center' },
  field: { height: 62, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderColor: '#333039' },
  label: { flex: 1, color: '#fff', fontFamily: fonts.semibold, fontSize: 16 },
  name: { width: '64%', color: '#fff', fontFamily: fonts.semibold, fontSize: 16, textAlign: 'right' },
  lineup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 14 },
  choice: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  picked: { borderColor: colors.onDarkAccent },
});
