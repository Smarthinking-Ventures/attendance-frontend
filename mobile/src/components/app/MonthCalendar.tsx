import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { colors, isSoftDay } from '@/constants/theme';
import { WEEKDAYS, fmtMonth, shiftMonth } from '@/lib/format';

/** The month's weeks, with null for the empty cells. Days before `start` are empty, and weeks without any day are left out. */
function weeksOf(month: string, start?: string) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = Array(new Date(y, m - 1, 1).getDay()).fill(null);
  for (let day = 1; day <= count; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    cells.push(start && date < start ? null : date);
  }
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7)).filter((week) => week.some(Boolean));
}

/**
 * Month grid. Used for My attendance (days coloured by status) and as the date picker in the leave and
 * correction forms (selected range highlighted). Cells share the available width, so it fits any phone.
 */
export function MonthCalendar({
  month,
  onMonthChange,
  colorOf,
  mutedOf,
  selected,
  isDisabled,
  today,
  onPress,
  minMonth,
  maxMonth,
  startDate,
  months = 1,
}: {
  month: string;
  onMonthChange: (m: string) => void;
  colorOf?: (date: string) => string | null;
  /** Days shown greyed out but still selectable (week offs and holidays in a leave range). */
  mutedOf?: (date: string) => boolean;
  selected?: { from: string | null; to: string | null };
  isDisabled?: (date: string) => boolean;
  today: string;
  onPress: (date: string) => void;
  minMonth?: string;
  maxMonth?: string;
  /** Days before this one are left out, not only greyed. For forms about today and later. */
  startDate?: string;
  /** Months shown under each other, so that the coming days are in view at the end of a month too. */
  months?: number;
}) {
  const canPrev = !minMonth || month > minMonth;
  const canNext = !maxMonth || shiftMonth(month, months - 1) < maxMonth;
  const inRange = (d: string) => !!selected?.from && d >= selected.from && d <= (selected.to ?? selected.from);
  const isEdge = (d: string) => d === selected?.from || d === selected?.to;

  return (
    <View>
      <View style={styles.head}>
        <Pressable accessibilityLabel="Previous month" disabled={!canPrev} onPress={() => onMonthChange(shiftMonth(month, -1))} style={[styles.nav, !canPrev && { opacity: 0.3 }]}>
          <ChevronLeft size={20} color={colors.muted} />
        </Pressable>
        <Txt size={15} weight="semibold">
          {fmtMonth(month)}
        </Txt>
        <Pressable accessibilityLabel="Next month" disabled={!canNext} onPress={() => onMonthChange(shiftMonth(month, 1))} style={[styles.nav, !canNext && { opacity: 0.3 }]}>
          <ChevronRight size={20} color={colors.muted} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Txt key={d} size={11} weight="semibold" color={colors.subtle} style={styles.weekday}>
            {d.toUpperCase()}
          </Txt>
        ))}
      </View>
      {Array.from({ length: months }, (_, i) => shiftMonth(month, i)).map((shown, i) => (
        <View key={shown}>
          {i > 0 && (
            <Txt size={15} weight="semibold" style={styles.nextMonth}>
              {fmtMonth(shown)}
            </Txt>
          )}
          {weeksOf(shown, startDate).map((week, r) => (
            <View key={r} style={styles.week}>
              {week.map((date, i) => {
                if (!date) return <View key={`b${i}`} style={styles.cell} />;
                const disabled = isDisabled?.(date) ?? false;
                const fill = colorOf?.(date) ?? null;
                const range = inRange(date);
                const edge = isEdge(date);
                const muted = !edge && !fill && (mutedOf?.(date) ?? false);
                const bg = edge ? colors.primary : fill ?? (range ? colors.primarySoft : muted ? colors.porcelain : 'transparent');
                const fg = disabled ? colors.lineStrong : edge ? '#fff' : fill ? (isSoftDay(fill) ? colors.ink : '#fff') : muted ? colors.subtle : colors.ink;
                return (
                  <Pressable key={date} style={styles.cell} disabled={disabled} onPress={() => onPress(date)} accessibilityLabel={date}>
                    <View style={[styles.day, { backgroundColor: bg }, date === today && styles.today]}>
                      <Txt size={13.5} weight="semibold" color={fg} style={{ lineHeight: 18 }}>
                        {Number(date.slice(8))}
                      </Txt>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  nav: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.porcelain },
  week: { flexDirection: 'row' },
  nextMonth: { textAlign: 'center', marginTop: 14, marginBottom: 6 },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 6, letterSpacing: 0.6 },
  // Fixed sizes: with aspectRatio the circle grew into a tall oval on wide screens and covered the week above.
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 2, borderColor: colors.primary },
});
