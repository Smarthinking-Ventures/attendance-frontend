import { ImageOff, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Image, Modal, PanResponder, Pressable, StyleSheet, View, type NativeTouchEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { errorMessage } from '@/lib/api/errors';
import { useSignedUrl } from '@/lib/api/queries';

const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;

/** Pinch to zoom, drag while zoomed, double tap to zoom in and out. */
function createZoom() {
  const value = { scale: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) };
  let now = { scale: 1, x: 0, y: 0 };
  /** Where the fingers and the photo were when this gesture, or a change in the number of fingers, began. */
  let from = { ...now, fingers: 0, spread: 0, fx: 0, fy: 0 };
  let lastTap = 0;
  let moved = false;

  /** Stays between 1 and MAX_ZOOM, and never leaves the screen empty on one side. */
  function limited(to: typeof now) {
    const { width, height } = Dimensions.get('window');
    const scale = Math.min(MAX_ZOOM, Math.max(1, to.scale));
    const keep = (v: number, size: number) => Math.min((size * (scale - 1)) / 2, Math.max((-size * (scale - 1)) / 2, v));
    return { scale, x: keep(to.x, width), y: keep(to.y, height) };
  }
  function set(to: typeof now) {
    now = limited(to);
    value.scale.setValue(now.scale);
    value.x.setValue(now.x);
    value.y.setValue(now.y);
  }
  function glide(to: typeof now) {
    now = limited(to);
    Animated.parallel(
      (['scale', 'x', 'y'] as const).map((k) => Animated.timing(value[k], { toValue: now[k], duration: 180, useNativeDriver: false })),
    ).start();
  }
  /** Middle of the fingers, from the centre of the screen, and the distance between the first two. */
  function read(touches: readonly NativeTouchEvent[]) {
    const { width, height } = Dimensions.get('window');
    const [a, b = a] = touches;
    return {
      fingers: Math.min(2, touches.length),
      spread: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
      fx: (a.pageX + b.pageX) / 2 - width / 2,
      fy: (a.pageY + b.pageY) / 2 - height / 2,
    };
  }

  const { panHandlers } = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      moved = false;
      from = { ...now, ...read(e.nativeEvent.touches.length ? e.nativeEvent.touches : [e.nativeEvent]) };
    },
    onPanResponderMove: (e, g) => {
      if (!e.nativeEvent.touches.length) return;
      const at = read(e.nativeEvent.touches);
      if (at.fingers !== from.fingers) {
        moved = true;
        from = { ...now, ...at };
        return;
      }
      if (Math.hypot(g.dx, g.dy) > 8) moved = true;
      const scale = at.fingers === 2 && from.spread > 0 ? Math.min(MAX_ZOOM, Math.max(1, (from.scale * at.spread) / from.spread)) : from.scale;
      // The point under the fingers stays under them.
      const k = scale / from.scale;
      set({ scale, x: at.fx - (from.fx - from.x) * k, y: at.fy - (from.fy - from.y) * k });
    },
    onPanResponderRelease: () => {
      if (moved) return;
      if (Date.now() - lastTap > DOUBLE_TAP_MS) {
        lastTap = Date.now();
        return;
      }
      lastTap = 0;
      if (now.scale > 1) glide({ scale: 1, x: 0, y: 0 });
      else glide({ scale: DOUBLE_TAP_ZOOM, x: from.fx * (1 - DOUBLE_TAP_ZOOM), y: from.fy * (1 - DOUBLE_TAP_ZOOM) });
    },
  });
  return { panHandlers, style: { transform: [{ translateX: value.x }, { translateY: value.y }, { scale: value.scale }] } };
}

/**
 * A stored photo on the whole screen, inside the app. `photoKey`: its storage key; null closes the viewer. Inside a
 * BottomSheet it must be one of its children: iOS shows only one window at a time from the same place.
 */
export function PhotoViewer({ photoKey, title, onClose }: { photoKey: string | null; title: string; onClose: () => void }) {
  return (
    <Modal visible={!!photoKey} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {photoKey && <Photo key={photoKey} photoKey={photoKey} title={title} onClose={onClose} />}
    </Modal>
  );
}

/** A stored photo shown in place, for example in the details of a request. A tap opens it on the whole screen. */
export function PhotoPreview({ photoKey, title }: { photoKey: string; title: string }) {
  const q = useSignedUrl(photoKey);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const missing = failed || q.isError || q.data === null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${title}, open full screen`} style={styles.preview}>
        {missing ? (
          <>
            <ImageOff size={24} color={colors.subtle} />
            <Txt size={13} color={colors.muted}>
              The photo could not be loaded. Tap to try again.
            </Txt>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.primary} />
            {q.data && <Image source={{ uri: q.data }} style={StyleSheet.absoluteFill} resizeMode="contain" onLoad={() => setFailed(false)} onError={() => setFailed(true)} />}
          </>
        )}
      </Pressable>
      <PhotoViewer
        photoKey={open ? photoKey : null}
        title={title}
        onClose={() => {
          setOpen(false);
          setFailed(false); // it may have loaded in there: look again
        }}
      />
    </>
  );
}

function Photo({ photoKey, title, onClose }: { photoKey: string; title: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const q = useSignedUrl(photoKey);
  const [zoom] = useState(createZoom);
  // Links work for 5 minutes and are renewed meanwhile: the photo on screen keeps the link it was loaded with.
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'shown' | 'failed'>('loading');
  if (!url && q.data && !q.isStale) setUrl(q.data);
  const failed = state === 'failed' || (!url && !q.isFetching && (q.isError || q.data === null));

  function again() {
    setUrl(null);
    setState('loading');
    void q.refetch();
  }

  return (
    <View style={styles.page}>
      {url && !failed && (
        <View style={StyleSheet.absoluteFill} {...zoom.panHandlers}>
          <Animated.Image
            source={{ uri: url }}
            style={[StyleSheet.absoluteFill, zoom.style]}
            resizeMode="contain"
            onLoad={() => setState('shown')}
            onError={() => setState('failed')}
            accessibilityLabel={title}
          />
        </View>
      )}
      {failed ? (
        <View style={styles.center}>
          <ImageOff size={40} color="#fff" />
          <Txt size={14} color="#fff" style={{ textAlign: 'center' }}>
            {q.isError ? errorMessage(q.error) : 'The photo could not be loaded.'}
          </Txt>
          <Button title="Try again" variant="secondary" onPress={again} />
        </View>
      ) : (
        state === 'loading' && (
          <View style={styles.center} pointerEvents="none">
            <ActivityIndicator size="large" color="#fff" />
          </View>
        )
      )}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Txt size={15} weight="semibold" color="#fff" numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Txt>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close photo" hitSlop={10} style={styles.close}>
          <X size={22} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { height: 240, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.porcelain, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 8 },
  page: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: 'rgba(0,0,0,0.45)' },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
});
