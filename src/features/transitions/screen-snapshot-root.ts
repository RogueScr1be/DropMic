import { createRef } from 'react';
import type { View } from 'react-native';

/**
 * A single shared ref pointing at whichever top-level screen fragment is
 * currently mounted in `AudioProofScreen` (splash / challenge-preparation /
 * welcome / the main AppShell tree — mutually exclusive branches of one
 * component; exactly one is ever mounted). Each branch wraps its own root in
 * a `<View ref={screenSnapshotRootRef} collapsable={false}>` (see
 * `src/app/index.tsx`). React always detaches an outgoing branch's ref before
 * attaching the incoming branch's, so at any instant this points at "the real
 * screen currently on screen" with no restructuring of index.tsx's control
 * flow. `SolariTransitionOverlay` reads `.current` at trigger time to capture
 * a snapshot of the outgoing screen for the tile-slice transition.
 */
export const screenSnapshotRootRef = createRef<View>();
