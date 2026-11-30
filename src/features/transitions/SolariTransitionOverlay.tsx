import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Canvas, Group, Image as SkiaImage, Rect, makeImageFromView, rect, type SkImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors } from '@/ui/theme';
import { useReducedMotion } from '@/features/first-use/use-reduced-motion';
import { useClackSound } from '@/features/solari/solari-sound';
import { screenSnapshotRootRef } from './screen-snapshot-root';

/**
 * A full-screen Solari-style curtain for a major screen change. Captures a real
 * snapshot of the outgoing screen (via Skia's `makeImageFromView`, see
 * `screenSnapshotRootRef`) the instant a transition is triggered, slices it into
 * a 4x6 grid, and flips each slice away like a split-flap panel — so the user
 * watches the actual outgoing buttons/text tear apart, rather than a blank
 * cover appearing on top of it. Each tile darkens as it rotates away (catching
 * the light like a physical flap) and goes transparent past the edge-on angle,
 * revealing the real, already-swapped destination screen underneath.
 *
 * The tile grid itself renders as Skia-native nodes inside ONE `<Canvas>`, not
 * 24 separate RN Views each wrapping their own Canvas, and critically: there is
 * NO opaque backing layer behind the grid. A first pass had both of these
 * wrong — 24 Canvases (GPU-surface-per-tile) caused a real mount stutter, and a
 * full-screen opaque RN `View` sat behind the tiles so a tile going transparent
 * revealed that flat color instead of the real destination screen, producing a
 * dead solid-color hold for however long the slowest tile's stagger took. The
 * destination screen is a normal view underneath this Canvas the whole time;
 * the Canvas's own surface is transparent everywhere nothing is actively
 * drawn, so a tile reaching its edge-on angle genuinely uncovers it.
 *
 * The real screen state only ever changes once something fully opaque is
 * covering it — either the reassembled tile grid (showing the snapshot, before
 * the wave starts) or, on a capture failure, a plain solid fallback cover. The
 * screen must never swap with nothing covering it. See `triggerTransition` and
 * `enterFallbackCover` below.
 *
 * `screenCaptureApproved` is a required, explicit opt-in: snapshotting is only
 * safe on a screen that (a) is rendered in the app's own main view tree, not a
 * native `<Modal>`/separate window (`makeImageFromView` can only see the tree
 * `screenSnapshotRootRef` is attached to) and (b) shows nothing a screenshot
 * shouldn't casually capture. Pass `false` to get the plain, instant-swap
 * fallback with no capture attempt at all — this is the correct choice for any
 * screen this hook hasn't been deliberately reviewed for. As of this file,
 * `screenCaptureApproved: true` is used only by `src/app/index.tsx`'s own four
 * top-level screen branches (splash, challenge-prep, welcome, the main app
 * shell) — all app-chrome/navigation screens with no per-user sensitive
 * content, all genuinely part of the view tree the ref points at.
 * `QuickReadFlow` renders inside a `<Modal>` and does not use this hook.
 *
 * On web (no native view snapshotting), under Reduced Motion, and when
 * `screenCaptureApproved` is false, this swaps immediately with no visual
 * transition at all — matching every other animation in this codebase's own
 * Reduced Motion convention (instant settle, never a softer cross-fade). One
 * shared in-flight guard (`activeRef`) covers all of these paths, plus the
 * full capture-and-flip path, so a rapid double-tap can never invoke the swap
 * callback twice regardless of which path it takes.
 */

export const SOLARI_TRANSITION_COLS = 4;
export const SOLARI_TRANSITION_ROWS = 6;
/** Tiles sit edge-to-edge (no RN flex gap) — a thin animated seam stroke per
 * tile draws the grid line instead, so there's no gap color to hide an opaque
 * backing behind. See the component doc comment above. */
export const SOLARI_TRANSITION_GAP = 0;
/** Each diagonal step starts this many ms after the one before it. */
export const SOLARI_TRANSITION_STEP_DELAY_MS = 26;
/** Hairline seam: the grid cracks into visible tiles before any tile moves. */
export const SOLARI_TRANSITION_SEAM_MS = 55;
/** Pre-flip recession: the whole grid eases back slightly before the wave starts. */
export const SOLARI_TRANSITION_UNLATCH_MS = 80;
export const SOLARI_TRANSITION_UNLATCH_SCALE = 0.97;
/** Gravity drop: 0deg (flat, showing the snapshot slice) to -90deg (edge-on). */
export const SOLARI_TRANSITION_DROP_DURATION_MS = 190;
/** Mechanical snap: -90deg to -180deg, revealing the live destination underneath. */
export const SOLARI_TRANSITION_REVEAL_DURATION_MS = 170;
/** How long the plain fallback cover holds after the swap before clearing, on a capture failure. */
export const SOLARI_TRANSITION_FALLBACK_HOLD_MS = 160;

/** A tile's distance along the diagonal sweep — tiles with the same value flip together. */
export function diagonalIndex(row: number, col: number): number {
  return row + col;
}

/** The single tile furthest along the sweep — the one whose completion ends the wave. */
export function maxDiagonalIndex(rows: number, cols: number): number {
  return (rows - 1) + (cols - 1);
}

/** Even panel sizing across the full screen, with a gap around and between every tile. */
export function tileLayout(screenWidth: number, screenHeight: number, cols: number, rows: number, gap: number) {
  return {
    tileWidth: (screenWidth - gap * (cols + 1)) / cols,
    tileHeight: (screenHeight - gap * (rows + 1)) / rows,
  };
}

export type SolariTransitionTriggerFn = (onMidpointSwap: () => void) => void;

type CurtainPhase = 'idle' | 'capturing' | 'tiles' | 'fallbackCover';

/**
 * `reducedMotionOverride`: pass this when the caller already has its own authoritative
 * `reducedMotion` value (e.g. a prop threaded down from a parent) — the hook below is
 * still called unconditionally (hooks must be), its result is just ignored in favor of
 * the override. Omit it to self-derive, matching `SolariTickerRow`/`WelcomeScreen`'s own
 * convention.
 *
 * `screenCaptureApproved`: required — see the component doc comment above for what this
 * means and which screens currently pass `true`.
 */
export function useSolariTransition(
  reducedMotionOverride: boolean | undefined,
  screenCaptureApproved: boolean,
): { triggerTransition: SolariTransitionTriggerFn; Overlay: React.ReactNode } {
  const selfDerivedReducedMotion = useReducedMotion();
  const reducedMotion = reducedMotionOverride ?? selfDerivedReducedMotion;
  const playClack = useClackSound(!reducedMotion);
  const [phase, setPhase] = useState<CurtainPhase>('idle');
  const [snapshot, setSnapshot] = useState<SkImage | null>(null);
  const [triggerId, setTriggerId] = useState(0);
  const swapCallbackRef = useRef<(() => void) | null>(null);
  // Shared across every path (native capture, web, Reduced Motion, unapproved
  // screens) so a rapid double-tap can never invoke the swap callback twice,
  // regardless of which path the first tap took.
  const activeRef = useRef(false);
  const mountedRef = useRef(true);
  const snapshotRef = useRef<SkImage | null>(null);
  // Bumped on every trigger and on every invalidation (background, unmount). A
  // pending capture/animation checks this before acting, so a late capture or
  // a stale callback from a previous trigger can never fire.
  const generationRef = useRef(0);

  const disposeCurrentSnapshot = useCallback(() => {
    snapshotRef.current?.dispose();
    snapshotRef.current = null;
  }, []);

  const finish = useCallback(() => {
    // Deliberately does NOT touch `swapCallbackRef` here: it must stay intact
    // until whichever effect actually needs to invoke it (the midpoint effect
    // for the tile path, the fallback-cover effect for the cover path) has had
    // its turn. React runs a tile's own completion effect before this hook's
    // own effects within the same commit, so clearing the ref here could race
    // ahead of the midpoint effect and silently drop the swap.
    activeRef.current = false;
    if (mountedRef.current) {
      setPhase('idle');
      setSnapshot(null);
    }
  }, []);

  /** Capture failed, or returned nothing to snapshot: a plain solid cover
   * stands in for the tile grid, so the swap always happens behind *something*
   * opaque — never with the real screen still visible. */
  const enterFallbackCover = useCallback(() => {
    if (!mountedRef.current) {
      finish();
      return;
    }
    setPhase('fallbackCover');
  }, [finish]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Invalidate anything in flight — a capture that resolves after unmount
      // must not touch state, and any `SkImage` already captured is released
      // immediately rather than waiting on GC (Skia images hold native/GPU
      // memory that JS garbage collection doesn't reliably reclaim).
      generationRef.current += 1;
      disposeCurrentSnapshot();
    };
  }, [disposeCurrentSnapshot]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' || !activeRef.current) {
        return;
      }
      // Backgrounded mid-flight: invalidate whatever capture or animation was
      // pending (a late-resolving capture must not display old-owner pixels or
      // invoke navigation after this), complete the swap immediately so the
      // app isn't left stuck on a half-transitioned screen on return, and
      // release the snapshot rather than holding it while backgrounded.
      generationRef.current += 1;
      disposeCurrentSnapshot();
      const swap = swapCallbackRef.current;
      swapCallbackRef.current = null;
      activeRef.current = false;
      if (mountedRef.current) {
        setPhase('idle');
        setSnapshot(null);
      }
      swap?.();
    });
    return () => subscription.remove();
  }, [disposeCurrentSnapshot]);

  const triggerTransition = useCallback<SolariTransitionTriggerFn>((onMidpointSwap) => {
    if (activeRef.current) {
      return; // Prevent double-tap overlaps, on every path.
    }
    activeRef.current = true;

    if (reducedMotion || Platform.OS === 'web' || !screenCaptureApproved) {
      // Reduced motion, no native view snapshotting on web, or a screen this
      // hook hasn't been approved to capture: skip the flip and swap immediately.
      onMidpointSwap();
      activeRef.current = false;
      return;
    }

    const myGeneration = ++generationRef.current;
    swapCallbackRef.current = onMidpointSwap;
    setPhase('capturing');
    setSnapshot(null);

    void makeImageFromView(screenSnapshotRootRef)
      .then((image) => {
        if (myGeneration !== generationRef.current) {
          image?.dispose(); // Invalidated (backgrounded/unmounted) before this resolved.
          return;
        }
        if (!image) {
          enterFallbackCover();
          return;
        }
        tapSolariHaptic();
        snapshotRef.current = image;
        if (mountedRef.current) {
          setSnapshot(image);
          setPhase('tiles');
          setTriggerId((id) => id + 1);
        } else {
          image.dispose();
        }
      })
      .catch(() => {
        if (myGeneration !== generationRef.current) {
          return;
        }
        enterFallbackCover();
      });
  }, [enterFallbackCover, reducedMotion, screenCaptureApproved]);

  // The grid is fully reassembled from the snapshot the instant it mounts (every
  // tile's own animated phase starts at 0 = flat, showing its slice) — so this is
  // the earliest point at which the real screen can safely change underneath it,
  // and the latest point at which it's still guaranteed safe: no tile has moved
  // yet, so none can have revealed anything. See the component doc comment above.
  useEffect(() => {
    if (phase !== 'tiles' || !snapshot) {
      return;
    }
    swapCallbackRef.current?.();
    swapCallbackRef.current = null;
    playClack();
  }, [phase, playClack, snapshot]);

  // The fallback cover is opaque the instant it mounts, so the same reasoning
  // applies: swap now, then clear the cover after a brief hold.
  useEffect(() => {
    if (phase !== 'fallbackCover') {
      return;
    }
    swapCallbackRef.current?.();
    swapCallbackRef.current = null;
    const timer = setTimeout(finish, SOLARI_TRANSITION_FALLBACK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [finish, phase]);

  const handleTilesComplete = useCallback(() => {
    disposeCurrentSnapshot();
    finish();
  }, [disposeCurrentSnapshot, finish]);

  const Overlay = phase === 'idle'
    ? null
    : phase === 'capturing'
      ? <View pointerEvents="auto" style={styles.capturingScrim} testID="solari-transition-overlay" />
      : phase === 'fallbackCover'
        ? <View pointerEvents="auto" style={styles.fallbackCover} testID="solari-transition-overlay" />
        : (
          <SolariCurtain
            onLastTileOpened={handleTilesComplete}
            snapshot={snapshot}
            triggerId={triggerId}
          />
        );

  return { triggerTransition, Overlay };
}

function tapSolariHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

function SolariCurtain({ onLastTileOpened, snapshot, triggerId }: {
  onLastTileOpened: () => void;
  snapshot: SkImage | null;
  triggerId: number;
}) {
  const { width, height } = useWindowDimensions();
  const { tileWidth, tileHeight } = tileLayout(width, height, SOLARI_TRANSITION_COLS, SOLARI_TRANSITION_ROWS, SOLARI_TRANSITION_GAP);
  const maxDiagonal = maxDiagonalIndex(SOLARI_TRANSITION_ROWS, SOLARI_TRANSITION_COLS);
  // Pre-flip "unlatch": the whole grid recedes slightly the moment the snapshot
  // is ready, before any individual tile starts its own wave.
  const recession = useSharedValue(1);
  // Hairline seam: a thin border fades in on every tile first, so the screen
  // visibly "cracks" into panels before any of them start to move.
  const seamOpacity = useSharedValue(0);

  useEffect(() => {
    if (!snapshot) {
      recession.value = 1;
      seamOpacity.value = 0;
      return;
    }
    recession.value = withSequence(
      withTiming(SOLARI_TRANSITION_UNLATCH_SCALE, { duration: SOLARI_TRANSITION_UNLATCH_MS, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: SOLARI_TRANSITION_UNLATCH_MS, easing: Easing.in(Easing.quad) }),
    );
    seamOpacity.value = withTiming(0.85, { duration: SOLARI_TRANSITION_SEAM_MS, easing: Easing.out(Easing.quad) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  const recessionStyle = useAnimatedStyle(() => ({ transform: [{ scale: recession.value }] }));

  if (!snapshot) {
    return null;
  }

  const tiles: { col: number; row: number }[] = [];
  for (let row = 0; row < SOLARI_TRANSITION_ROWS; row += 1) {
    for (let col = 0; col < SOLARI_TRANSITION_COLS; col += 1) {
      tiles.push({ col, row });
    }
  }

  return (
    <Animated.View pointerEvents="auto" style={[styles.tilesOverlay, recessionStyle]} testID="solari-transition-overlay">
      {/* One Canvas for the whole grid, not one per tile — 24 separate Canvases
          each allocate their own GPU surface on mount, which is the real
          source of the stutter right as the wave starts. The Canvas's own
          surface is transparent everywhere nothing is drawn, so a tile that
          has rotated past edge-on genuinely uncovers the destination screen
          mounted underneath — there is no opaque layer of any kind here. */}
      <Canvas style={StyleSheet.absoluteFill}>
        {tiles.map(({ col, row }) => (
          <SolariTileGroup
            col={col}
            key={`${row}-${col}`}
            onLastTileOpened={diagonalIndex(row, col) === maxDiagonal ? onLastTileOpened : undefined}
            row={row}
            screenHeight={height}
            screenWidth={width}
            seamOpacity={seamOpacity}
            snapshot={snapshot}
            tileHeight={tileHeight}
            tileWidth={tileWidth}
            triggerId={triggerId}
          />
        ))}
      </Canvas>
    </Animated.View>
  );
}

type TileGroupProps = {
  col: number;
  onLastTileOpened?: () => void;
  row: number;
  screenHeight: number;
  screenWidth: number;
  seamOpacity: ReturnType<typeof useSharedValue<number>>;
  snapshot: SkImage;
  tileHeight: number;
  tileWidth: number;
  triggerId: number;
};

function SolariTileGroup({ col, onLastTileOpened, row, screenHeight, screenWidth, seamOpacity, snapshot, tileHeight, tileWidth, triggerId }: TileGroupProps) {
  // 0 = flat (showing the snapshot slice), 1 = edge-on (-90deg), 2 = flipped
  // past vertical (-180deg) — invisible from 1 onward, revealing the real,
  // already-swapped screen underneath.
  const progress = useSharedValue(0);

  useEffect(() => {
    if (triggerId === 0) {
      return;
    }
    progress.value = 0;
    const delay = SOLARI_TRANSITION_UNLATCH_MS + diagonalIndex(row, col) * SOLARI_TRANSITION_STEP_DELAY_MS;
    progress.value = withDelay(
      delay,
      withSequence(
        // Gravity drop: accelerates away, like a flap falling under its own weight.
        withTiming(1, { duration: SOLARI_TRANSITION_DROP_DURATION_MS, easing: Easing.in(Easing.poly(3)) }),
        // Mechanical snap: decelerates into the stop, revealing the destination.
        withTiming(2, { duration: SOLARI_TRANSITION_REVEAL_DURATION_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished && onLastTileOpened) {
            runOnJS(onLastTileOpened)();
          }
        }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerId]);

  const x = col * tileWidth;
  const y = row * tileHeight;
  const cx = x + tileWidth / 2;
  const cy = y + tileHeight / 2;

  // Rotates the tile around its own center — the Solari hinge — using Skia's
  // real 3D transform support (a genuine 4x4 matrix, not a 2D affine one), so
  // `perspective`/`rotateX` here are not an approximation.
  const transform = useDerivedValue(() => {
    const degrees = interpolate(progress.value, [0, 1, 2], [0, -90, -180], Extrapolation.CLAMP);
    const radians = (degrees * Math.PI) / 180;
    return [
      { translateX: cx }, { translateY: cy },
      { perspective: 700 }, { rotateX: radians },
      { translateX: -cx }, { translateY: -cy },
    ];
  });

  // Hidden once edge-on or past it — reveals the live screen underneath,
  // since nothing else in this Canvas is drawing over that tile's area.
  const groupOpacity = useDerivedValue(() => (progress.value < 1 ? 1 : 0));

  // Rotational shading: darkens as the tile tilts away from the light source,
  // over the same 0->1 span as the drop. The one addition that makes a flat
  // `rotateX` read as a physical, lit flap instead of a 2D box squishing.
  const shadeOpacity = useDerivedValue(() => interpolate(progress.value, [0, 1], [0, 0.45], Extrapolation.CLAMP));

  const tileClip = rect(x, y, tileWidth, tileHeight);

  return (
    <Group opacity={groupOpacity} transform={transform}>
      <Group clip={tileClip}>
        {/* fit="fill" with the screen's own logical width/height scales the
            snapshot (captured at physical/3x resolution) down to exactly
            match the live screen underneath — fit="none" with a manually
            scaled width/height still draws at the image's intrinsic (physical)
            pixel size, which is what produced the ~3x zoom jump. */}
        <SkiaImage fit="fill" height={screenHeight} image={snapshot} width={screenWidth} x={0} y={0} />
        <Rect color={colors.inkStrong} height={tileHeight} opacity={shadeOpacity} width={tileWidth} x={x} y={y} />
        <Rect
          color={colors.board}
          height={tileHeight}
          opacity={seamOpacity}
          strokeWidth={1.5}
          style="stroke"
          width={tileWidth}
          x={x}
          y={y}
        />
      </Group>
    </Group>
  );
}

const styles = StyleSheet.create({
  tilesOverlay: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 999,
  },
  capturingScrim: {
    backgroundColor: 'transparent',
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 999,
  },
  // Capture failed (or returned nothing): a plain, fully opaque stand-in for
  // the tile grid — the swap always happens behind something solid, never
  // with the real screen still visible underneath.
  fallbackCover: {
    backgroundColor: colors.inkStrong,
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 999,
  },
});
