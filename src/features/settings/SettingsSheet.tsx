import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

import { AuthServiceError, deleteAccount, getSession, signOut } from '@/features/auth/auth-service';
import { ActionButton } from '@/ui/ActionButton';
import { responsiveLayout } from '@/ui/responsive';
import { colors, radii, spacing, typography } from '@/ui/theme';

type AccountState = 'checking' | 'anonymous' | 'signed-in' | 'unavailable';
type Origin = { height: number; width: number; x: number; y: number };

const EXPAND_DURATION_MS = 360;
const COLLAPSE_DURATION_MS = 260;
const BOUNCE_PRESS_SCALE = 0.96;
/** Lets iOS finish dismissing this Modal before another one is presented. */
const SIGN_IN_HANDOFF_DELAY_MS = 60;

export function SettingsSheet({
  onClose,
  onOpenSignIn,
  onSignedOut,
  origin = null,
  visible,
}: {
  onClose: () => void;
  onOpenSignIn: () => void;
  onSignedOut: () => void;
  /** Where the header's Settings button sat at the moment it was tapped — the panel expands from here and retracts back into it. A `null` (not yet measured) falls back to an approximate top-right header position. */
  origin?: Origin | null;
  visible: boolean;
}) {
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { horizontalPadding } = responsiveLayout({ height: screenHeight, insets, width: screenWidth });
  const fallbackOrigin: Origin = {
    height: 48,
    width: 48,
    x: screenWidth - insets.right - horizontalPadding - 48,
    y: insets.top + spacing.sm,
  };
  const effectiveOrigin = origin ?? fallbackOrigin;

  const [accountState, setAccountState] = useState<AccountState>('checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirmationVisible, setDeleteConfirmationVisible] = useState(false);

  // Render-time derived state (React's own documented pattern for adjusting
  // state in response to a prop change, rather than inside an effect — see
  // CompletionBloomTransition's own identical use of it): the moment
  // `visible` differs from what was last seen, `capturedOrigin`/
  // `overlayMounted` are decided right here, synchronously. The animation
  // itself must start from a FIXED point captured once per opening, not one
  // that keeps tracking live window-dimension changes (e.g. a rotation
  // mid-animation) the way `effectiveOrigin` above does — hence capturing it
  // into state here rather than reading a ref during render (which React
  // Compiler correctly flags: a ref mutated in an effect is not guaranteed
  // to reflect the latest value by the time render reads it).
  const [trackedVisible, setTrackedVisible] = useState(visible);
  const [overlayMounted, setOverlayMounted] = useState(visible);
  const [capturedOrigin, setCapturedOrigin] = useState<Origin>(effectiveOrigin);
  const [expandProgress] = useState(() => new Animated.Value(visible ? 1 : 0));
  if (visible !== trackedVisible) {
    setTrackedVisible(visible);
    if (visible) {
      setCapturedOrigin(effectiveOrigin);
      setOverlayMounted(true);
    }
  }

  useEffect(() => {
    if (!visible) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setAccountState('checking');
      setError(null);
      setDeleteConfirmationVisible(false);
      try {
        const session = await getSession();
        if (!cancelled) {
          setAccountState(session?.user && session.user.is_anonymous === false ? 'signed-in' : 'anonymous');
        }
      } catch {
        if (!cancelled) {
          setAccountState('unavailable');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  // Sign-in lives in its own Modal. iOS cannot present one Modal while another is
  // still dismissing: doing both in the same tick can leave this transparent,
  // full-screen Modal stuck invisibly on top and swallowing every touch. So the
  // sign-in request waits until the collapse has finished and this Modal is gone.
  const pendingSignInRef = useRef(false);
  const onOpenSignInRef = useRef(onOpenSignIn);
  useEffect(() => {
    onOpenSignInRef.current = onOpenSignIn;
  }, [onOpenSignIn]);
  const handoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (trackedVisible) {
      Animated.timing(expandProgress, { duration: EXPAND_DURATION_MS, toValue: 1, useNativeDriver: false }).start();
    } else {
      Animated.timing(expandProgress, { duration: COLLAPSE_DURATION_MS, toValue: 0, useNativeDriver: false }).start(({ finished }) => {
        if (finished) {
          setOverlayMounted(false);
          if (pendingSignInRef.current) {
            pendingSignInRef.current = false;
            handoffTimerRef.current = setTimeout(() => onOpenSignInRef.current(), SIGN_IN_HANDOFF_DELAY_MS);
          }
        }
      });
    }
  }, [expandProgress, trackedVisible]);

  useEffect(() => () => {
    if (handoffTimerRef.current) {
      clearTimeout(handoffTimerRef.current);
    }
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (settingsError) {
      setError(settingsError instanceof AuthServiceError ? settingsError.message : 'Settings action failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () =>
    void run(async () => {
      await signOut();
      onSignedOut();
      onClose();
    });

  const handleDelete = () =>
    void run(async () => {
      await deleteAccount();
      onSignedOut();
      onClose();
    });

  const openSignIn = () => {
    pendingSignInRef.current = true;
    onClose();
  };

  if (!overlayMounted) {
    return null;
  }

  const o = capturedOrigin;
  const panelStyle = {
    borderRadius: expandProgress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }),
    height: expandProgress.interpolate({ inputRange: [0, 1], outputRange: [o.height, screenHeight] }),
    left: expandProgress.interpolate({ inputRange: [0, 1], outputRange: [o.x, 0] }),
    opacity: expandProgress.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }),
    top: expandProgress.interpolate({ inputRange: [0, 1], outputRange: [o.y, 0] }),
    width: expandProgress.interpolate({ inputRange: [0, 1], outputRange: [o.width, screenWidth] }),
  };
  const contentStyle = {
    opacity: expandProgress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0, 1] }),
    transform: [{ translateY: expandProgress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [18, 18, 0] }) }],
  };

  return (
    <Modal accessibilityViewIsModal animationType="none" onRequestClose={onClose} transparent visible={overlayMounted}>
      <View style={styles.root}>
        <Animated.View style={[styles.panel, panelStyle]}>
          {isLiquidGlassAvailable() ? (
            <>
              <GlassView glassEffectStyle="regular" style={StyleSheet.absoluteFill} tintColor={colors.bgSurface} />
              {/* The native glass's own tint alone reads closer to a light,
                  barely-tinted clear pane than the reference video's dark,
                  saturated "thick glass" look — this scrim guarantees that
                  look (and the white text's contrast against it) regardless
                  of exactly how strongly a given OS build tints "regular". */}
              <View style={[StyleSheet.absoluteFill, styles.scrim]} />
            </>
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.opaqueFallback]} />
          )}
          <Animated.View style={[styles.content, contentStyle, { paddingTop: insets.top + spacing.lg }]}>
            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
              <View style={styles.header}>
                <Text style={styles.kicker}>SETTINGS</Text>
                <Pressable accessibilityLabel="Close Settings" accessibilityRole="button" onPress={onClose} style={styles.close}>
                  <Text style={styles.closeText}>Close</Text>
                </Pressable>
              </View>

              <Text accessibilityRole="header" style={styles.title}>Settings</Text>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Account</Text>
                <Text accessibilityLiveRegion="polite" style={styles.body}>{accountCopy(accountState)}</Text>
                {accountState === 'anonymous' && (
                  <Bouncy><ActionButton label="Returning user? Sign in" onDarkSurface onPress={openSignIn} secondary /></Bouncy>
                )}
                {accountState === 'signed-in' && (
                  <>
                    <Bouncy><ActionButton disabled={busy} label={busy ? 'Signing out…' : 'Sign out'} onDarkSurface onPress={handleSignOut} secondary /></Bouncy>
                    {!deleteConfirmationVisible ? (
                      <Bouncy><ActionButton label="Delete account" onDarkSurface onPress={() => setDeleteConfirmationVisible(true)} secondary /></Bouncy>
                    ) : (
                      <View style={styles.dangerBox}>
                        <Text style={styles.dangerText}>Delete account metadata and sign out of this device?</Text>
                        <Bouncy><ActionButton disabled={busy} label={busy ? 'Deleting…' : 'Delete account'} onPress={handleDelete} /></Bouncy>
                        <Bouncy><ActionButton label="Keep account" onDarkSurface onPress={() => setDeleteConfirmationVisible(false)} secondary /></Bouncy>
                      </View>
                    )}
                  </>
                )}
              </View>

              {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/**
 * A quick spring-scale on touch — the "bouncy feedback" look from the
 * reference video's toggle switches, applied here to this sheet's own
 * buttons since it has no toggles of its own. Plain React Native `Animated`
 * (not Reanimated), matching this app's own established pattern for a
 * press-triggered scale (see WelcomeScreen's Start button) rather than a
 * Reanimated shared value, which React Compiler flags when mutated directly
 * from a touch handler. Purely decorative: it never intercepts the press
 * itself, so the wrapped `ActionButton`'s own onPress/disabled/accessibility
 * behavior is untouched.
 */
function Bouncy({ children }: { children: ReactNode }) {
  const [scale] = useState(() => new Animated.Value(1));
  const pressIn = () => { Animated.spring(scale, { friction: 5, tension: 300, toValue: BOUNCE_PRESS_SCALE, useNativeDriver: true }).start(); };
  const pressOut = () => { Animated.spring(scale, { friction: 4, tension: 240, toValue: 1, useNativeDriver: true }).start(); };
  return (
    <Animated.View onTouchCancel={pressOut} onTouchEnd={pressOut} onTouchStart={pressIn} style={{ transform: [{ scale }] }}>
      {children}
    </Animated.View>
  );
}

function accountCopy(accountState: AccountState) {
  switch (accountState) {
    case 'checking':
      return 'Checking account status…';
    case 'signed-in':
      return 'You’re signed in. New Drops can attach to this account.';
    case 'anonymous':
      return 'You can record anonymously. Sign in here before recording if you already have a DropMic account.';
    case 'unavailable':
      return 'Account setup is not configured here. Recordings remain on this device.';
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  panel: { overflow: 'hidden', position: 'absolute' },
  // iOS <26 / Android / web: no real Liquid Glass available — this keeps the
  // panel legible rather than rendering nothing, matching this app's
  // established pattern of a plain fallback when a native-only visual
  // feature isn't present (see SolariTransitionOverlay's web fallback).
  opaqueFallback: { backgroundColor: 'rgba(8, 31, 51, 0.92)' },
  scrim: { backgroundColor: 'rgba(8, 31, 51, 0.62)' },
  content: { flex: 1 },
  scrollContent: { gap: spacing.lg, paddingBottom: spacing.xxxl, paddingHorizontal: spacing.xxl },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  kicker: { color: colors.coral, ...typography.eyebrow },
  close: { justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.xs },
  closeText: { color: colors.textPrimary, ...typography.label },
  title: { color: colors.textPrimary, fontFamily: typography.displayFamily, ...typography.displayMedium },
  card: { backgroundColor: 'rgba(255, 255, 255, 0.1)', borderColor: 'rgba(255, 255, 255, 0.22)', borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md, padding: spacing.lg },
  cardTitle: { color: colors.textPrimary, ...typography.title },
  body: { color: 'rgba(255, 255, 255, 0.78)', ...typography.body },
  dangerBox: { gap: spacing.md },
  dangerText: { color: colors.dangerSoft, fontSize: 14, lineHeight: 21 },
  error: { backgroundColor: colors.bgElevated, borderColor: colors.danger, borderLeftWidth: 3, borderRadius: radii.md, color: colors.danger, fontSize: 14, lineHeight: 21, padding: spacing.md },
});
