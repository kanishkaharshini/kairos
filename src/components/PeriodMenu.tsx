import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MenuDivider, MenuHeader, MenuOption } from '@/components/Dropdown';
import { MiniCalendar } from '@/components/MiniCalendar';
import { periodEnd, type Period } from '@/lib/vision';
import { fonts, useTheme } from '@/theme';

/** The second dropdown: which day, week, month or year. */
export function PeriodMenu({
  period,
  anchor,
  today,
  onPick,
}: {
  period: Period;
  anchor: Date;
  today: Date;
  onPick: (date: Date) => void;
}) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();
  const isSel = (date: Date) => periodEnd(period, date) === periodEnd(period, anchor);
  const option = (label: string, date: Date, hint?: string) => (
    <MenuOption key={label} label={label} hint={hint} selected={isSel(date)} onPress={() => onPick(date)} />
  );
  const short = (date: Date) => date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  switch (period) {
    case 'day':
      return (
        <>
          {option('Yesterday', new Date(y, m, d - 1), short(new Date(y, m, d - 1)))}
          {option('Today', new Date(y, m, d), short(today))}
          {option('Tomorrow', new Date(y, m, d + 1), short(new Date(y, m, d + 1)))}
          <MenuDivider />
          <MenuHeader>Pick a date</MenuHeader>
          <MiniCalendar value={anchor} today={today} onSelect={onPick} />
        </>
      );
    case 'week': {
      const range = (offset: number) => {
        const end = new Date(periodEnd('week', new Date(y, m, d + offset * 7)) - 1);
        const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
        return `${short(start)} – ${short(end)}`;
      };
      return (
        <>
          {option('Last week', new Date(y, m, d - 7), range(-1))}
          {option('This week', new Date(y, m, d), range(0))}
          {option('Next week', new Date(y, m, d + 7), range(1))}
        </>
      );
    }
    case 'month':
      return (
        <>
          {option('Last month', new Date(y, m - 1, 1))}
          {option('This month', new Date(y, m, 1))}
          {option('Next month', new Date(y, m + 1, 1))}
          <MenuDivider />
          <MonthGrid anchor={anchor} onPick={onPick} />
        </>
      );
    case 'year':
      return (
        <>
          {option(String(y), new Date(y, 0, 1), 'This year')}
          {option(String(y + 1), new Date(y + 1, 0, 1))}
          {option(String(y + 2), new Date(y + 2, 0, 1))}
          <MenuDivider />
          <OtherYear anchor={anchor} thisYear={y} onPick={onPick} />
        </>
      );
  }
}

/** January to December for any year, with ‹ › to change the year. */
function MonthGrid({ anchor, onPick }: { anchor: Date; onPick: (date: Date) => void }) {
  const theme = useTheme();
  const [year, setYear] = useState(anchor.getFullYear());
  return (
    <>
      <MenuHeader right={<YearStep year={year} onChange={setYear} />}>Months</MenuHeader>
      <View style={styles.monthGrid}>
        {Array.from({ length: 12 }, (_, i) => {
          const date = new Date(year, i, 1);
          const selected = anchor.getFullYear() === year && anchor.getMonth() === i;
          return (
            <Pressable
              key={i}
              onPress={() => onPick(date)}
              accessibilityRole="button"
              accessibilityLabel={date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.monthCell,
                {
                  backgroundColor: selected ? theme.text : pressed ? theme.surface : 'transparent',
                  borderColor: selected ? theme.text : theme.border,
                },
              ]}
            >
              <Text style={[styles.monthText, { color: selected ? theme.background : theme.text }]}>
                {date.toLocaleDateString(undefined, { month: 'short' })}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

/** Any other year: step to it, then open it. */
function OtherYear({ anchor, thisYear, onPick }: { anchor: Date; thisYear: number; onPick: (date: Date) => void }) {
  const theme = useTheme();
  const shownYear = anchor.getFullYear();
  const [year, setYear] = useState(shownYear > thisYear + 2 || shownYear < thisYear ? shownYear : thisYear + 3);
  return (
    <>
      <MenuHeader>Other years</MenuHeader>
      <View style={styles.otherYear}>
        <YearStep year={year} onChange={setYear} large />
        <Pressable
          onPress={() => onPick(new Date(year, 0, 1))}
          accessibilityRole="button"
          accessibilityLabel={`Open ${year}`}
          style={({ pressed }) => [styles.go, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.goText, { color: theme.background }]}>Open</Text>
        </Pressable>
      </View>
    </>
  );
}

function YearStep({ year, onChange, large }: { year: number; onChange: (y: number) => void; large?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.yearStep}>
      <Pressable onPress={() => onChange(year - 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous year">
        <Text style={[styles.yearArrow, { color: theme.text }]}>‹</Text>
      </Pressable>
      <Text style={[large ? styles.yearLarge : styles.yearText, { color: theme.text }]}>{year}</Text>
      <Pressable onPress={() => onChange(year + 1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Next year">
        <Text style={[styles.yearArrow, { color: theme.text }]}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8, gap: 6 },
  monthCell: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
  },
  monthText: { fontFamily: fonts.regular, fontSize: 13 },
  otherYear: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  yearStep: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  yearArrow: { fontFamily: fonts.light, fontSize: 20, lineHeight: 22, paddingHorizontal: 4 },
  yearText: { fontFamily: fonts.regular, fontSize: 13 },
  yearLarge: { fontFamily: fonts.light, fontSize: 20, minWidth: 54, textAlign: 'center' },
  go: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  goText: { fontFamily: fonts.medium, fontSize: 13 },
});
