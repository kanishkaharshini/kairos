import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { Dropdown, MenuOption } from '@/components/Dropdown';
import { MiniCalendar } from '@/components/MiniCalendar';
import { PeriodMenu } from '@/components/PeriodMenu';
import { Screen } from '@/components/Screen';
import { SpendChart } from '@/components/SpendChart';
import {
  budgetFor,
  budgetFromRow,
  budgetToRow,
  buckets,
  defaultDay,
  entryFromRow,
  entryToRow,
  plannedFor,
  rangeText,
  spentIn,
  total,
  type Budget,
  type BudgetRow,
  type Entry,
  type EntryRow,
} from '@/lib/budget';
import { useCollection } from '@/lib/collection';
import { addDays, dateKey, fromKey } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { CURRENCY_SYMBOL, money, parseMoney } from '@/lib/money';
import { newId } from '@/lib/tasks';
import { periodAt, type Period } from '@/lib/vision';
import { fonts, useTheme } from '@/theme';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

// Reserved status colour for going over budget (always shown with the word "Over").
const OVER = '#C0605A';

/** The current time, for saving (only called from event handlers). */
const stamp = () => Date.now();

export default function BudgetScreen() {
  const theme = useTheme();
  const budgets = useCollection<Budget, BudgetRow>({
    table: 'budgets',
    fromRow: budgetFromRow,
    toRow: budgetToRow,
    orderBy: 'ends_at',
  });
  const entries = useCollection<Entry, EntryRow>({ table: 'budget_entries', fromRow: entryFromRow, toRow: entryToRow });

  const [period, setPeriod] = useState<Period>('month');
  const [now, setNow] = useState(() => Date.now());
  const [anchor, setAnchor] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const today = new Date(now);

  const [adding, setAdding] = useState<'spent' | 'plan' | null>(null);
  const [editingBudget, setEditingBudget] = useState(false);

  const view = periodAt(period, new Date(anchor), today);
  const budget = budgetFor(budgets.items, period, view.endsAt);
  const spent = spentIn(entries.items, period, view.endsAt);
  const plan = plannedFor(entries.items, period, view.endsAt);
  const spentTotal = total(spent);
  const planTotal = total(plan);
  const planPaid = total(plan.filter((e) => e.day !== null));
  const extra = total(spent.filter((e) => !e.planned));
  const left = budget ? budget.amount - spentTotal : null;
  const over = left !== null && left < 0;
  const chartData = buckets(period, view.endsAt, spent, today);
  const error = budgets.error ?? entries.error;

  const togglePaid = (e: Entry) => {
    if (e.day) tap();
    else success();
    void entries.update(e.id, { day: e.day ? null : defaultDay(period, view.endsAt, today) });
  };

  const saveBudget = async (amount: number | null) => {
    setEditingBudget(false);
    if (amount === null) {
      if (budget) await budgets.remove(budget.id);
      return;
    }
    if (budget) await budgets.update(budget.id, { amount });
    else await budgets.add({ id: newId(), period, endsAt: view.endsAt, amount });
  };

  return (
    <Screen title="Budget">
      <View style={styles.controls}>
        <Dropdown label={PERIODS.find((p) => p.key === period)!.label} accessibilityLabel="Budget for" strong menuWidth={200}>
          {(close) =>
            PERIODS.map((p) => (
              <MenuOption
                key={p.key}
                label={p.label}
                selected={period === p.key}
                onPress={() => {
                  setPeriod(p.key);
                  setAnchor(now);
                  close();
                }}
              />
            ))
          }
        </Dropdown>
        <Dropdown key={period} label={view.label} accessibilityLabel={`Which ${period}`} menuWidth={period === 'day' ? 300 : 270}>
          {(close) => (
            <PeriodMenu
              period={period}
              anchor={new Date(anchor)}
              today={today}
              onPick={(d) => {
                setAnchor(d.getTime());
                close();
              }}
            />
          )}
        </Dropdown>
      </View>
      <Text style={[styles.note, { color: theme.faint }]}>{rangeText(period, view.endsAt)}</Text>
      {error ? <Text style={[styles.error, { color: OVER }]}>{error}</Text> : null}

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Headline numbers */}
        <View style={[styles.card, { borderColor: theme.border }]}>
          <View style={styles.tiles}>
            <Pressable
              onPress={() => setEditingBudget(true)}
              accessibilityRole="button"
              accessibilityLabel={budget ? `Budget ${money(budget.amount)}. Change` : 'Set a budget'}
              style={styles.tile}
            >
              <Text style={[styles.tileLabel, { color: theme.muted }]}>Budget</Text>
              {budget ? (
                <Text style={[styles.tileValue, { color: theme.text }]}>{money(budget.amount)}</Text>
              ) : (
                <Text style={[styles.tileSet, { color: theme.text, borderBottomColor: theme.faint }]}>Set budget</Text>
              )}
            </Pressable>
            <View style={styles.tile}>
              <Text style={[styles.tileLabel, { color: theme.muted }]}>Spent</Text>
              <Text style={[styles.tileValue, { color: theme.text }]}>{money(spentTotal)}</Text>
            </View>
            <View style={styles.tile}>
              <Text style={[styles.tileLabel, { color: over ? OVER : theme.muted }]}>{over ? '⚠ Over by' : 'Left'}</Text>
              <Text style={[styles.tileValue, { color: theme.text }]}>
                {left === null ? '—' : money(Math.abs(left))}
              </Text>
            </View>
          </View>
          {budget ? (
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, (spentTotal / Math.max(1, budget.amount)) * 100)}%`,
                    backgroundColor: over ? OVER : theme.chart,
                  },
                ]}
              />
            </View>
          ) : null}
          <Text style={[styles.small, { color: theme.muted }]}>
            {planTotal ? `Planned ${money(planTotal)} · ${money(planPaid)} paid` : ''}
            {extra ? `  ·  Extra spending ${money(extra)}` : ''}
          </Text>
        </View>

        {/* Graph */}
        {period !== 'day' ? (
          <View style={[styles.card, { borderColor: theme.border }]}>
            <SpendChart key={`${period}-${view.endsAt}`} data={chartData} title={period === 'year' ? 'Spending by month' : 'Spending by day'} />
          </View>
        ) : null}

        {/* Plan */}
        <Section
          title="Plan"
          action="+ Add to plan"
          onAction={() => setAdding('plan')}
        >
          {plan.map((e) => (
            <Row
              key={e.id}
              entry={e}
              paid={e.day !== null}
              onToggle={() => togglePaid(e)}
              onRemove={() => void entries.remove(e.id)}
            />
          ))}
        </Section>

        {/* Spending */}
        <Section
          title="Spent"
          action="+ Add spending"
          onAction={() => setAdding('spent')}
        >
          {spent.map((e, i) => (
            <View key={e.id}>
              {period !== 'day' && (i === 0 || spent[i - 1].day !== e.day) ? (
                <Text style={[styles.dayHead, { color: theme.faint }]}>
                  {fromKey(e.day!).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}
                </Text>
              ) : null}
              <Row entry={e} tag={e.planned ? 'planned' : 'extra'} onRemove={() => void entries.remove(e.id)} />
            </View>
          ))}
        </Section>
      </ScrollView>

      <Pressable
        onPress={() => setAdding('spent')}
        accessibilityRole="button"
        accessibilityLabel="Add spending"
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Text style={[styles.fabText, { color: theme.text }]}>+</Text>
      </Pressable>

      <AddSheet
        mode={adding}
        periodLabel={view.label}
        firstDay={defaultDay(period, view.endsAt, today)}
        today={today}
        onClose={() => setAdding(null)}
        onSave={(mode, amount, note, day) => {
          setAdding(null);
          success();
          void entries.add({
            id: newId(),
            amount,
            note,
            day: mode === 'spent' ? day : null,
            planned: mode === 'plan',
            period: mode === 'plan' ? period : null,
            endsAt: mode === 'plan' ? view.endsAt : null,
            createdAt: stamp(),
          });
        }}
      />

      <BudgetSheet
        visible={editingBudget}
        label={view.label}
        current={budget?.amount ?? null}
        onClose={() => setEditingBudget(false)}
        onSave={saveBudget}
      />
    </Screen>
  );
}

function Section({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action: string;
  onAction: () => void;
  children: React.ReactNode[];
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{title}</Text>
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.sectionAction, { color: theme.muted }]}>{action}</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

function Row({
  entry,
  paid,
  tag,
  onToggle,
  onRemove,
}: {
  entry: Entry;
  paid?: boolean;
  tag?: string;
  onToggle?: () => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  return (
    <Animated.View
      entering={FadeIn.duration(250)}
      layout={LinearTransition.duration(200)}
      style={[styles.row, { borderBottomColor: theme.border }]}
    >
      {onToggle ? (
        <Pressable
          onPress={onToggle}
          hitSlop={8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: paid }}
          accessibilityLabel={`Paid: ${entry.note || 'planned item'}`}
          style={[styles.check, { borderColor: paid ? theme.text : theme.faint, backgroundColor: paid ? theme.text : 'transparent' }]}
        >
          {paid ? <Text style={[styles.tick, { color: theme.background }]}>✓</Text> : null}
        </Pressable>
      ) : null}
      <View style={styles.rowText}>
        <Text
          style={[styles.rowNote, { color: paid ? theme.muted : theme.text }, paid && styles.struck]}
          numberOfLines={1}
        >
          {entry.note || 'Untitled'}
        </Text>
        {tag ? <Text style={[styles.tag, { color: theme.faint }]}>{tag}</Text> : null}
        {paid !== undefined ? (
          <Text style={[styles.tag, { color: theme.faint }]}>{paid ? `paid ${fromKey(entry.day!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : 'not paid yet'}</Text>
        ) : null}
      </View>
      <Text style={[styles.rowAmount, { color: theme.text }]}>{money(entry.amount)}</Text>
      <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${entry.note}`}>
        <Text style={[styles.remove, { color: theme.faint }]}>×</Text>
      </Pressable>
    </Animated.View>
  );
}

function AddSheet({
  mode,
  periodLabel,
  firstDay,
  today,
  onClose,
  onSave,
}: {
  mode: 'spent' | 'plan' | null;
  periodLabel: string;
  firstDay: string;
  today: Date;
  onClose: () => void;
  onSave: (mode: 'spent' | 'plan', amount: number, note: string, day: string) => void;
}) {
  return (
    <Modal visible={mode !== null} transparent animationType="fade" onRequestClose={onClose}>
      {mode ? (
        <AddBody
          key={mode}
          initialMode={mode}
          periodLabel={periodLabel}
          firstDay={firstDay}
          today={today}
          onClose={onClose}
          onSave={onSave}
        />
      ) : null}
    </Modal>
  );
}

function AddBody({
  initialMode,
  periodLabel,
  firstDay,
  today,
  onClose,
  onSave,
}: {
  initialMode: 'spent' | 'plan';
  periodLabel: string;
  firstDay: string;
  today: Date;
  onClose: () => void;
  onSave: (mode: 'spent' | 'plan', amount: number, note: string, day: string) => void;
}) {
  const theme = useTheme();
  const [mode, setMode] = useState(initialMode);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(firstDay);
  const [picking, setPicking] = useState(false);
  const value = parseMoney(amount);
  const todayKey = dateKey(today);
  const yesterdayKey = dateKey(addDays(today, -1));

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.sheetBackdrop, { backgroundColor: theme.overlay }]}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <View style={[styles.segment, { borderColor: theme.border }]}>
          {(['spent', 'plan'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setMode(m)}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === m }}
              style={[styles.segmentItem, mode === m && { backgroundColor: theme.text }]}
            >
              <Text style={[styles.segmentText, { color: mode === m ? theme.background : theme.muted }]}>
                {m === 'spent' ? 'I spent' : 'Plan it'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.amountRow}>
          <Text style={[styles.currency, { color: theme.muted }]}>{CURRENCY_SYMBOL}</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="0"
            placeholderTextColor={theme.faint}
            keyboardType="decimal-pad"
            autoFocus
            style={[styles.amount, { color: theme.text }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            accessibilityLabel="Amount"
          />
        </View>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="What for"
          placeholderTextColor={theme.faint}
          returnKeyType="done"
          style={[
            styles.field,
            { color: theme.text, borderBottomColor: theme.border },
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
          ]}
          accessibilityLabel="What for"
        />

        {mode === 'spent' ? (
          <View style={styles.days}>
            {[
              { key: todayKey, label: 'Today' },
              { key: yesterdayKey, label: 'Yesterday' },
            ].map((d) => (
              <Pressable
                key={d.key}
                onPress={() => {
                  setDay(d.key);
                  setPicking(false);
                }}
                style={[styles.dayChip, { borderColor: day === d.key ? theme.text : theme.border, backgroundColor: day === d.key ? theme.text : 'transparent' }]}
              >
                <Text style={[styles.dayChipText, { color: day === d.key ? theme.background : theme.muted }]}>{d.label}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => setPicking((p) => !p)}
              style={[
                styles.dayChip,
                {
                  borderColor: day !== todayKey && day !== yesterdayKey ? theme.text : theme.border,
                  backgroundColor: day !== todayKey && day !== yesterdayKey ? theme.text : 'transparent',
                },
              ]}
            >
              <Text style={[styles.dayChipText, { color: day !== todayKey && day !== yesterdayKey ? theme.background : theme.muted }]}>
                {day !== todayKey && day !== yesterdayKey
                  ? fromKey(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                  : 'Pick a date'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.small, { color: theme.muted, marginTop: 14 }]}>Goes on the plan for {periodLabel.toLowerCase().startsWith('this') || ['Today', 'Tomorrow', 'Yesterday'].includes(periodLabel) ? periodLabel.toLowerCase() : periodLabel}. Tick it when you pay.</Text>
        )}
        {mode === 'spent' && picking ? (
          <MiniCalendar
            value={fromKey(day)}
            today={today}
            onSelect={(d) => {
              setDay(dateKey(d));
              setPicking(false);
            }}
          />
        ) : null}

        <View style={styles.sheetActions}>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.cancel, { color: theme.muted }]}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={value === null || value === 0}
            onPress={() => value && onSave(mode, value, note.trim(), day)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.save,
              { backgroundColor: theme.text, opacity: value === null || value === 0 ? 0.25 : pressed ? 0.7 : 1 },
            ]}
          >
            <Text style={[styles.saveText, { color: theme.background }]}>{mode === 'spent' ? 'Add' : 'Add to plan'}</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function BudgetSheet({
  visible,
  label,
  current,
  onClose,
  onSave,
}: {
  visible: boolean;
  label: string;
  current: number | null;
  onClose: () => void;
  onSave: (amount: number | null) => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible ? <BudgetBody label={label} current={current} onClose={onClose} onSave={onSave} /> : null}
    </Modal>
  );
}

function BudgetBody({
  label,
  current,
  onClose,
  onSave,
}: {
  label: string;
  current: number | null;
  onClose: () => void;
  onSave: (amount: number | null) => void;
}) {
  const theme = useTheme();
  const [amount, setAmount] = useState(current === null ? '' : String(current));
  const value = parseMoney(amount);
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.sheetBackdrop, { backgroundColor: theme.overlay }]}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <Text style={[styles.sheetTitle, { color: theme.text }]}>Budget for {label.toLowerCase().startsWith('this') || ['Today', 'Tomorrow', 'Yesterday'].includes(label) ? label.toLowerCase() : label}</Text>
        <View style={styles.amountRow}>
          <Text style={[styles.currency, { color: theme.muted }]}>{CURRENCY_SYMBOL}</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="0"
            placeholderTextColor={theme.faint}
            keyboardType="decimal-pad"
            autoFocus
            style={[styles.amount, { color: theme.text }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            accessibilityLabel="Budget amount"
          />
        </View>
        <View style={styles.sheetActions}>
          {current !== null ? (
            <Pressable onPress={() => onSave(null)} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.cancel, { color: OVER }]}>Remove budget</Text>
            </Pressable>
          ) : (
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.cancel, { color: theme.muted }]}>Cancel</Text>
            </Pressable>
          )}
          <Pressable
            disabled={value === null}
            onPress={() => onSave(value)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: value === null ? 0.25 : pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.saveText, { color: theme.background }]}>Save</Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 24 },
  note: { fontFamily: fonts.light, fontSize: 12, letterSpacing: 0.3, paddingHorizontal: 24, marginTop: 10 },
  error: { fontFamily: fonts.regular, fontSize: 13, paddingHorizontal: 24, marginTop: 6, lineHeight: 19 },
  scroll: { padding: 24, paddingTop: 16, paddingBottom: 120, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 20, padding: 18, gap: 14 },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: { flex: 1, gap: 4 },
  tileLabel: { fontFamily: fonts.regular, fontSize: 12 },
  tileValue: { fontFamily: fonts.medium, fontSize: 19, letterSpacing: -0.2 },
  tileSet: { fontFamily: fonts.regular, fontSize: 15, alignSelf: 'flex-start', borderBottomWidth: 1, marginTop: 2 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  small: { fontFamily: fonts.light, fontSize: 13, lineHeight: 19 },
  section: { gap: 4, marginTop: 6 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  sectionTitle: { fontFamily: fonts.regular, fontSize: 17 },
  sectionAction: { fontFamily: fonts.regular, fontSize: 13 },
  dayHead: { fontFamily: fonts.regular, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginTop: 14, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 12, lineHeight: 14 },
  rowText: { flex: 1, gap: 2 },
  rowNote: { fontFamily: fonts.regular, fontSize: 15 },
  struck: { textDecorationLine: 'line-through' },
  tag: { fontFamily: fonts.light, fontSize: 11 },
  rowAmount: { fontFamily: fonts.regular, fontSize: 15 },
  remove: { fontSize: 20, lineHeight: 22, paddingHorizontal: 2 },
  fab: {
    position: 'absolute',
    right: 24,
    bottom: 32,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  fabText: { fontFamily: fonts.thin, fontSize: 30, lineHeight: 34 },
  sheetBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { width: '100%', maxWidth: 400, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth * 2, padding: 20 },
  sheetTitle: { fontFamily: fonts.regular, fontSize: 16 },
  segment: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 999, padding: 3, alignSelf: 'flex-start' },
  segmentItem: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
  segmentText: { fontFamily: fonts.regular, fontSize: 13 },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginTop: 18, gap: 6 },
  currency: { fontFamily: fonts.light, fontSize: 30 },
  amount: { flex: 1, fontFamily: fonts.light, fontSize: 38, paddingVertical: 4 },
  field: { fontFamily: fonts.light, fontSize: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth * 2, marginTop: 6 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  dayChip: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  dayChipText: { fontFamily: fonts.regular, fontSize: 13 },
  sheetActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  cancel: { fontFamily: fonts.regular, fontSize: 14 },
  save: { borderRadius: 999, paddingHorizontal: 22, paddingVertical: 10 },
  saveText: { fontFamily: fonts.medium, fontSize: 14 },
});
