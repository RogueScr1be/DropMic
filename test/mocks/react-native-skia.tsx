import React from 'react';
import { View } from 'react-native';
import { jest } from '@jest/globals';

/**
 * A minimal Jest test double for `@shopify/react-native-skia`, covering only
 * the surface this app's own Skia components actually use
 * (SolariTransitionOverlay, ActionButtonRingAccent, ActionButtonHighlightAccent,
 * ElectricBorder).
 * Skia's own official `jestSetup.js` needs a `global.CanvasKit` + custom test
 * environment wired up to exercise its real mock renderer — far more than
 * these components' tests need, since they're testing each component's own
 * trigger/geometry/conditional-rendering contract, not Skia's own rendering.
 * Every shape here renders as a plain, inert `View`; `makeImageFromView` is a
 * `jest.fn()` each test configures its own resolution/rejection for.
 */

export function Canvas({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

export function Image() {
  return <View />;
}

export function Group({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

export function Circle() {
  return <View />;
}

export function Rect({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

export function RoundedRect({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

export function Path() {
  return <View />;
}

export function LinearGradient() {
  return <View />;
}

export function RadialGradient() {
  return <View />;
}

export function Blur() {
  return <View />;
}

export function BlurMask() {
  return <View />;
}

export function Mask({ children }: { children?: React.ReactNode }) {
  return <View>{children}</View>;
}

export function DashPathEffect() {
  return <View />;
}

export function Text() {
  return <View />;
}

export function rect(x: number, y: number, width: number, height: number) {
  return { height, width, x, y };
}

export function vec(x = 0, y = 0) {
  return { x, y };
}

/**
 * A minimal stand-in for `Skia.Path.Make()` — just enough for
 * DropMicLiquidLoader's path-building worklets to run without throwing
 * under test; the actual point data is never asserted on (these components'
 * tests cover the progress/geometry math separately, in liquid-loading.test.ts).
 */
function makeFakePath() {
  const path = {
    addPath: () => path,
    addRRect: () => path,
    close: () => path,
    cubicTo: () => path,
    lineTo: () => path,
    moveTo: () => path,
  };
  return path;
}

export const Skia = {
  Path: { Make: makeFakePath },
  RRectXY: (rect: { height: number; width: number; x: number; y: number }, rx: number, ry: number) => ({ ...rect, rx, ry }),
  XYWHRect: (x: number, y: number, width: number, height: number) => ({ height, width, x, y }),
};

/**
 * A minimal stand-in for an `SkFont`, just the one method StudioDigitCell
 * actually calls (`measureText(...).width`). Monospace-ish: every character
 * reports a width proportional to its own length, so per-character layout
 * math in tests is deterministic without needing a real typeface.
 */
export function matchFont(style: { fontSize?: number } = {}) {
  const fontSize = style.fontSize ?? 14;
  return {
    getMetrics: () => ({ ascent: -fontSize * 0.75, descent: fontSize * 0.2, leading: 0 }),
    measureText: (text: string) => ({ height: fontSize, width: text.length * fontSize * 0.6, x: 0, y: 0 }),
  };
}

export type SkImage = {
  dispose: () => void;
  height: () => number;
  width: () => number;
};

export function makeFakeSkImage(width = 1170, height = 2532): SkImage {
  return { dispose: jest.fn(), height: () => height, width: () => width };
}

export const makeImageFromView = jest.fn<() => Promise<SkImage | null>>(() => Promise.resolve(makeFakeSkImage()));
