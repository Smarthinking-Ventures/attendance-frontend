import * as Battery from 'expo-battery';
import * as Notifications from 'expo-notifications';
import { BatteryWarning, BellOff, ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';

type Problem = 'off' | 'battery' | null;

async function findProblem(): Promise<Problem> {
  if (Platform.OS !== 'android') return null;
  if ((await Notifications.getPermissionsAsync()).status !== 'granted') return 'off';
  return (await Battery.isBatteryOptimizationEnabledAsync()) ? 'battery' : null;
}

/** Inbox: what in the phone's settings keeps notifications from arriving while the app is closed. Gone once it is fixed. */
export function PushHelpCard() {
  const [problem, setProblem] = useState<Problem>(null);
  useEffect(() => {
    const check = () => void findProblem().then(setProblem).catch(() => undefined);
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
  if (!problem) return null;
  const Icon = problem === 'off' ? BellOff : BatteryWarning;
  return (
    <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" style={styles.card}>
      <Icon size={18} color={colors.warningInk} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt size={13.5} weight="semibold" color={colors.warningInk}>
          {problem === 'off' ? 'Notifications are turned off' : 'Not getting notifications when the app is closed?'}
        </Txt>
        <Txt size={12.5}>
          {problem === 'off'
            ? 'Tap to open Settings, then turn on Notifications.'
            : 'Tap to open Settings, then set Battery to Unrestricted. If your phone has Auto-launch or Autostart, turn it on too.'}
        </Txt>
      </View>
      <ChevronRight size={16} color={colors.warningInk} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.warningSoft, borderRadius: radius.lg, padding: 14, marginBottom: 12 },
});
