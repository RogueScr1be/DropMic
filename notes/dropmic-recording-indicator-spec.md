# Live recording indicator + Saving transition — spec

Status: implemented in `src/features/recording/RecordingIndicator.tsx`, uncommitted, simulator-verified via a synthetic replay harness (no repeated real recordings used to tune it). Recorder behavior is unchanged except for one passive, additive flag (below).

## What it replaces
`RecordingView`'s old `RecordingPulse`: a single dot on an infinite 900ms opacity loop, identical whether or not anyone was actually speaking. It never reflected real audio and never changed shape when recording stopped.

## Mechanism
A 5-bar level meter (`colors.coral`, DropMic's existing accent), middle bars most responsive (fixed coefficients `[0.55, 0.85, 1, 0.85, 0.55]`, not randomized), with a resting baseline (22% of full height) so a bar is never fully flat/invisible even at silence.

- **Live** (`isIndicatorLive`): only true while `phase === 'recording'`, motion is allowed, and a real metering reading is present. Each bar eases toward the new reading at `RECORDING_INDICATOR_LIVE_STEP_MS` (160ms), timed to land just before the recorder's own ~200ms poll interval delivers the next sample.
- **Settled** (every other case — paused, completing, metering unavailable, or Reduced Motion): all bars ease to the flat baseline at `RECORDING_INDICATOR_SETTLE_MS` (110ms) — deliberately *faster* than the live step, so Stop reads as a prompt, immediate cue rather than a lingering fade. A unit test pins `SETTLE_MS < LIVE_STEP_MS`.
- **Phase weight**: opacity crossfades (`RECORDING_INDICATOR_PHASE_FADE_MS`, 180ms) between recording (1.0), completing/"Saving" (0.7), and paused (0.45, matching the old dot's dimming).
- Under Reduced Motion every duration is forced to 0 — fully static, no animated frames at all, matching the house convention already used by ScoreReveal/TakeTwoCompare/SolariBoard.

## Real metering (the one recorder-options change)
`useLocalAudioRecorder`'s `recorderOptions` now sets `isMeteringEnabled: true`. This is passive instrumentation, not a behavior change: same file, same format, same stream (on web it reuses the recorder's own `getUserMedia` stream for the analyser, no extra permission prompt). The hook exposes `metering: recorderState.metering ?? null` — a real dBFS reading, or `null` when the platform/device hasn't reported one yet. The indicator never fabricates a value for `null`; it shows the honest static baseline instead.

`normalizeMeteringLevel` clamps dBFS to a practical speaking range (`METER_FLOOR_DB = -50`, `METER_CEILING_DB = -6`, matching the recorder's own `20·log10(rms)` convention where -160 is silence) and maps it to 0–1.

## Synthetic replay harness (how this was tuned)
`scripts/ui-preview/dev-preview.tsx` → `?screen=meter`. A canned, deterministic dBFS sequence (30 samples, approximating real speech dynamics: quiet lead-in, two risen phrases with a peak, a mid-sequence pause, fade to silence) replays through the *same production* `RecordingIndicator` at the recorder's own 200ms cadence. Controls: play/pause the replay, restart, and jump the phase to Recording/Paused/Stop→Saving on demand — so the live→settle transition, the static fallback, and Reduced Motion can all be checked repeatably with no microphone and no real recording. `?nometer=1` forces metering null regardless of the replay; `?reduced=1` forces Reduced Motion.

## Verified on simulator (via the harness)
- Live: bars visibly track the replayed level, biggest in the middle.
- Stop → Saving: bars flatten to the baseline within a few frames and dim, while the replay itself pauses (no more "live" input once stopped).
- Metering unavailable: flat baseline at full opacity while still labeled "recording" — honest, not a fake pulse.
- Reduced Motion: flat baseline even while fed a real, moving sample.

A live end-to-end pass through the real app (New Drop → duration → countdown → recording) was attempted but blocked by this worktree's local mock auth proxy being stopped (`EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321`, a QA-only proxy, separate from the real local Supabase stack on 54321) — unrelated to metering or the recorder. The production wiring (same component, same props) is otherwise covered by the harness and by `RecordingIndicator.test.ts`/`use-local-audio-recorder.test.tsx`.

## Exports
`METER_BAR_COUNT`, `METER_FLOOR_DB`, `METER_CEILING_DB`, `RECORDING_INDICATOR_LIVE_STEP_MS`, `RECORDING_INDICATOR_SETTLE_MS`, `RECORDING_INDICATOR_PHASE_FADE_MS`, `normalizeMeteringLevel`, `meterBarHeights`, `isIndicatorLive`, `indicatorOpacity`.

## Incidental fix
`jest.config.js`'s `testMatch` only matched `*.test.ts`, silently excluding 5 pre-existing `*.test.tsx` suites (`AppHeader`, `DropWait`, `solari-sound`, `HoldToCancel`, `use-local-audio-recorder`) from `npm test`. All 5 already passed; now included. Found because `use-local-audio-recorder.test.tsx` — the file I needed to extend for metering — was one of the silently-skipped suites.
