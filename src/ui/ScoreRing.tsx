import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { colors, typography } from './theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const GAP_DEGREES = 10;
const SEGMENT_DEGREES = 80;
const GLIDE_DELAY_MS = 180;
const GLIDE_DURATION_MS = 420;

export type ScoreRingDimension = {
  key: string;
  label: string;
  color: string;
  take1: number;
  take2: number;
};

export function ScoreRing({
  centerCategory,
  dimensions,
  overallTake1,
  overallTake2,
  reducedMotion,
  showTakeTwo,
  size = 184,
  strokeWidth = 6,
}: {
  centerCategory: string;
  dimensions: ScoreRingDimension[];
  overallTake1: number | null;
  overallTake2: number | null;
  reducedMotion: boolean;
  showTakeTwo: boolean;
  size?: number;
  strokeWidth?: number;
}) {
  const t = useSharedValue(reducedMotion ? (showTakeTwo ? 1 : 0) : 0);
  const fromRef = useRef(showTakeTwo);

  useEffect(() => {
    if (reducedMotion) {
      t.value = showTakeTwo ? 1 : 0;
      fromRef.current = showTakeTwo;
      return;
    }
    if (fromRef.current === showTakeTwo) return;
    t.value = showTakeTwo ? 0 : 1;
    t.value = withDelay(
      GLIDE_DELAY_MS,
      withTiming(showTakeTwo ? 1 : 0, { duration: GLIDE_DURATION_MS, easing: Easing.out(Easing.cubic) }),
    );
    fromRef.current = showTakeTwo;
  }, [reducedMotion, showTakeTwo, t]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const segmentLength = (SEGMENT_DEGREES / 360) * circumference;
  const segments = dimensions.map((dimension, index) => ({
    ...dimension,
    startAngle: -90 + index * (SEGMENT_DEGREES + GAP_DEGREES),
  }));

  return (
    <View style={[styles.wrapper, { height: size, width: size }]}>
      <Svg height={size} width={size}>
        {segments.map((segment) => (
          <RingSegment
            key={segment.key}
            circumference={circumference}
            color={segment.color}
            radius={radius}
            segmentLength={segmentLength}
            size={size}
            startAngle={segment.startAngle}
            strokeWidth={strokeWidth}
            t={t}
            take1={segment.take1}
            take2={segment.take2}
          />
        ))}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={styles.category} numberOfLines={2}>{centerCategory}</Text>
        <Text accessibilityElementsHidden style={styles.score}>
          {overallTake1 === null || overallTake2 === null
            ? 'Task not met'
            : `Drop Score ${showTakeTwo ? overallTake2 : overallTake1}`}
        </Text>
      </View>
    </View>
  );
}

function RingSegment({
  circumference,
  color,
  radius,
  segmentLength,
  size,
  startAngle,
  strokeWidth,
  t,
  take1,
  take2,
}: {
  circumference: number;
  color: string;
  radius: number;
  segmentLength: number;
  size: number;
  startAngle: number;
  strokeWidth: number;
  t: SharedValue<number>;
  take1: number;
  take2: number;
}) {
  const trackDash = `${segmentLength} ${circumference - segmentLength}`;
  const animatedProps = useAnimatedProps(() => {
    const value = take1 + (take2 - take1) * t.value;
    const fillLength = segmentLength * (Math.max(0, Math.min(100, value)) / 100);
    return { strokeDasharray: `${fillLength} ${circumference - fillLength}` };
  });

  return (
    <>
      <Circle
        cx={size / 2}
        cy={size / 2}
        fill="none"
        origin={`${size / 2}, ${size / 2}`}
        r={radius}
        rotation={startAngle}
        stroke={colors.scoreTrack}
        strokeDasharray={trackDash}
        strokeLinecap="round"
        strokeWidth={strokeWidth}
      />
      <AnimatedCircle
        animatedProps={animatedProps}
        cx={size / 2}
        cy={size / 2}
        fill="none"
        origin={`${size / 2}, ${size / 2}`}
        r={radius}
        rotation={startAngle}
        stroke={color}
        strokeLinecap="round"
        strokeWidth={strokeWidth}
      />
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', position: 'absolute' },
  category: { color: colors.scoreLabel, fontFamily: typography.displayFamily, fontSize: 18, textAlign: 'center' },
  score: { color: colors.scoreLabel, fontSize: 15, fontWeight: '700', marginTop: 4 },
});
