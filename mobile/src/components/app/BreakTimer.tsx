import { Coffee } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { breakElapsedMs } from '@/lib/attendance/break';
import { fmtClock, fmtMinutes, fmtTime } from '@/lib/format';
import type { Today } from '@/types/api';

/** Home: the running break, counted every second from the server's start time, so it is right after the app was closed too. */
export function BreakTimer({ today, fetchedAt }: { today: Today; fetchedAt: number }) {
  const now = useNow(1000);
  const elapsed = breakElapsedMs(today, fetchedAt, now);
  if (elapsed === null) return null;
  const earlier = today.break_minutes;
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Coffee size={15} color={colors.warningInk} />
        <Txt size={13} weight="semibold" color={colors.warningInk}>
          On break
        </Txt>
      </View>
      <Txt size={34} weight="semibold" color={colors.warningInk} style={styles.clock}>
        {fmtClock(elapsed)}
      </Txt>
      <Txt size={12.5} color={colors.ink} style={{ textAlign: 'center' }}>
        Started at {fmtTime(today.break_started_at)}
        {earlier > 0 ? ` · ${fmtMinutes(earlier)} of breaks before this` : ''}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', alignItems: 'center', gap: 2, backgroundColor: colors.warningSoft, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 14, marginTop: 16 },
  // digits of one width, so the clock does not shake every second
  clock: { fontVariant: ['tabular-nums'] },
});
