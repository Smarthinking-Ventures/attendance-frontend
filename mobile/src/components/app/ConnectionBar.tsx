import { CloudOff, WifiOff } from 'lucide-react-native';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ui';
import { colors } from '@/constants/theme';
import { getMobileConfig } from '@/lib/api/endpoints';
import { useConnection } from '@/lib/net/connection';

const TRY_MS = 8_000;

/** A line under every screen while there really is no connection: what is wrong, and that nothing has to be done. */
export function ConnectionBar() {
  const { offline, unreachable } = useConnection();
  const insets = useSafeAreaInsets();
  const shown = offline || unreachable;

  // Any answer hides the bar and loads the screens again (live/updates.ts).
  useEffect(() => {
    if (!shown) return;
    const ask = () => void getMobileConfig().catch(() => undefined);
    const tick = setInterval(ask, TRY_MS);
    ask();
    return () => clearInterval(tick);
  }, [shown]);

  if (!shown) return null;
  const Icon = offline ? WifiOff : CloudOff;
  return (
    <View style={[styles.bar, { paddingBottom: 10 + insets.bottom }]} accessibilityLiveRegion="polite">
      <Icon size={18} color="#fff" />
      <View style={{ flex: 1 }}>
        <Txt size={13} weight="semibold" color="#fff">
          {offline ? 'Your phone has no internet' : 'The server is not answering'}
        </Txt>
        <Txt size={12} color="#fff" style={{ opacity: 0.85 }}>
          {offline ? 'Turn on Wi-Fi or mobile data. The app continues by itself.' : 'Weak signal, or the server is restarting. Trying again by itself.'}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, backgroundColor: colors.navy },
});
