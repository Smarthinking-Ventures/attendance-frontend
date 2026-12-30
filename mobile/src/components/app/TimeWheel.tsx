import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, type ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet, Button, Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { fmtHm } from '@/lib/format';

const ROW = 42;
/** Rows in view above and below the chosen one. */
const SIDE = 2;
const HEIGHT = ROW * (2 * SIDE + 1);
/** Rows drawn above and below the chosen one. More than are in view, so that a fast spin shows no gaps. */
const DRAWN = 12;

const HOURS = ['12', ...Array.from({ length: 11 }, (_, i) => String(i + 1))];
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const HALVES = ['AM', 'PM'];

/** A row leans back and fades the further it is from the middle, as on a drum. */
function drum(scroll: Animated.Value, row: number) {
  const steps = [-3, -2, -1, 0, 1, 2, 3];
  const by = <T extends number | string>(outputRange: T[]) => scroll.interpolate({ inputRange: steps.map((s) => (row + s) * ROW), outputRange: outputRange as string[], extrapolate: 'clamp' });
  return {
    opacity: by([0, 0.22, 0.5, 1, 0.5, 0.22, 0]),
    transform: [
      { perspective: 600 },
      // a row below the middle (scroll is still before it) moves up a little, one above it moves down
      { translateY: by([-26, -9, -1, 0, 1, 9, 26]) },
      { rotateX: by(['-75deg', '-52deg', '-26deg', '0deg', '26deg', '52deg', '75deg']) },
    ],
  };
}

/** One column. `turns` repeats the values, so that 12 is followed by 1 and 59 by 00. */
function Column({ label, values, initial, onChange, turns = 1 }: { label: string; values: string[]; initial: number; onChange: (index: number) => void; turns?: number }) {
  const count = values.length * turns;
  const [start] = useState(() => Math.floor(turns / 2) * values.length + initial);
  const [offset] = useState(() => ({ x: 0, y: start * ROW }));
  const [scroll] = useState(() => new Animated.Value(start * ROW));
  const [row, setRow] = useState(start);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  const onScroll = useMemo(
    () =>
      Animated.event<{ contentOffset: { y: number } }>([{ nativeEvent: { contentOffset: { y: scroll } } }], {
        useNativeDriver: true,
        listener: (e) => setRow(Math.min(count - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)))),
      }),
    [count, scroll],
  );
  useEffect(() => onChange(row % values.length), [row, values, onChange]);

  const go = (to: number) => {
    if (to >= 0 && to < count) list.current?.scrollTo({ y: to * ROW, animated: true });
  };
  const first = Math.max(0, row - DRAWN);
  const last = Math.min(count - 1, row + DRAWN);

  return (
    <View
      style={styles.column}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: values[row % values.length] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => go(row + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <Animated.ScrollView
        ref={list}
        style={{ height: HEIGHT }}
        contentContainerStyle={{ height: count * ROW + 2 * SIDE * ROW }}
        contentOffset={offset}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={ROW}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        nestedScrollEnabled
      >
        {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((r) => (
          <Animated.View key={r} style={[styles.row, { top: (r + SIDE) * ROW }, drum(scroll, r)]}>
            <Pressable onPress={() => go(r)} style={styles.press}>
              <Txt size={23} weight="medium" maxFontSizeMultiplier={1.2} style={{ lineHeight: 30 }}>
                {values[r % values.length]}
              </Txt>
            </Pressable>
          </Animated.View>
        ))}
      </Animated.ScrollView>
    </View>
  );
}

/** Hour, minute and AM/PM wheels, as in the iPhone's alarm. `initial` and the answer are 'HH:mm'. */
function TimeWheel({ initial, onChange }: { initial: string; onChange: (hm: string) => void }) {
  const [h0, m0] = initial.split(':').map(Number);
  const [hour, setHour] = useState(h0 % 12);
  const [minute, setMinute] = useState(m0);
  const [half, setHalf] = useState(h0 < 12 ? 0 : 1);
  const hm = `${String(hour + half * 12).padStart(2, '0')}:${MINUTES[minute]}`;
  useEffect(() => onChange(hm), [hm, onChange]);

  return (
    <View style={styles.wheel}>
      <View style={styles.band} pointerEvents="none" />
      <Column label="Hour" values={HOURS} initial={h0 % 12} onChange={setHour} turns={60} />
      <Column label="Minute" values={MINUTES} initial={m0} onChange={setMinute} turns={20} />
      <Column label="AM or PM" values={HALVES} initial={h0 < 12 ? 0 : 1} onChange={setHalf} />
    </View>
  );
}

/** The wheel in a sheet. Nothing changes until the button is pressed. */
export function TimeSheet({ open, title, initial, onClose, onDone }: { open: boolean; title: string; initial: string; onClose: () => void; onDone: (hm: string) => void }) {
  const [hm, setHm] = useState(initial);
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={`Set ${fmtHm(hm)}`}
          size="lg"
          onPress={() => {
            onDone(hm);
            onClose();
          }}
        />
      }
    >
      <TimeWheel initial={initial} onChange={setHm} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wheel: { flexDirection: 'row', justifyContent: 'center', height: HEIGHT, overflow: 'hidden' },
  band: { position: 'absolute', left: 0, right: 0, top: SIDE * ROW, height: ROW, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  column: { width: 84 },
  row: { position: 'absolute', left: 0, right: 0, height: ROW },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
