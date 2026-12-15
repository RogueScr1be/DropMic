import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import {
  configureAutomaticAudioMode,
  configureExplicitPlaybackAudioMode,
  configureRecordingAudioMode,
} from '@/features/audio/audio-mode';
import { detectWebRecordingMimeType } from './web-recording-format';

const recorderOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  directory: 'document' as const,
  // Passive instrumentation only: asks the OS/browser to also report an audio level
  // alongside the unchanged recording itself (same file, same format, same stream;
  // on web this reuses the recorder's own getUserMedia stream, no extra permission).
  isMeteringEnabled: true,
  ...(Platform.OS === 'web'
    ? { mimeType: detectWebRecordingMimeType() ?? undefined }
    : {}),
};

export function useLocalAudioRecorder(screenFocused: boolean) {
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useAudioRecorder(recorderOptions, (status) => {
    if (status.error) {
      setError(status.error);
    }
  });
  const recorderState = useAudioRecorderState(recorder, 200);
  const player = useAudioPlayer();
  const playerStatus = useAudioPlayerStatus(player);
  const lastPlayerUri = useRef<string | null>(null);
  const [isPlaybackPlaying, setIsPlaybackPlaying] = useState(false);
  const recorderPhase = useRef<'idle' | 'prepared' | 'recording' | 'paused' | 'finalized'>('idle');
  const [meteringActive, setMeteringActive] = useState(false);
  const [appForeground, setAppForeground] = useState(AppState.currentState === 'active');
  const finalizedUri = useRef<string | null>(null);
  const retainedUris = useRef(new Set<string>());
  const deletedUris = useRef(new Set<string>());
  const releasedBlobUris = useRef(new Set<string>());
  const deletePromises = useRef(new Map<string, Promise<void>>());
  const finalizePromise = useRef<Promise<string | null> | null>(null);
  const discardPromise = useRef<Promise<void> | null>(null);
  const finalizedFileSequence = useRef(0);

  useEffect(() => {
    void getRecordingPermissionsAsync().then((permission) => setPermissionGranted(permission.granted));
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppForeground(state === 'active');
      if (state !== 'active') setMeteringActive(false);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (lastPlayerUri.current) {
      setIsPlaybackPlaying(Boolean(playerStatus.playing) && !playerStatus.didJustFinish);
    }
  }, [playerStatus.didJustFinish, playerStatus.playing]);

  const requestPermission = useCallback(async () => {
    const permission = await requestRecordingPermissionsAsync();
    setPermissionGranted(permission.granted);
    return permission.granted;
  }, []);

  const prepare = useCallback(async () => {
    setMeteringActive(false);
    setError(null);
    finalizedUri.current = null;
    finalizePromise.current = null;
    discardPromise.current = null;
    try {
      await configureRecordingAudioMode();
      await recorder.prepareToRecordAsync();
      recorderPhase.current = 'prepared';
    } catch (prepareError) {
      recorderPhase.current = 'idle';
      await configureAutomaticAudioMode().catch(() => undefined);
      throw prepareError;
    }
  }, [recorder]);

  const start = useCallback(async () => {
    if (recorderPhase.current !== 'prepared') {
      return;
    }
    recorder.record();
    recorderPhase.current = 'recording';
    setMeteringActive(true);
  }, [recorder]);

  const pause = useCallback(async () => {
    if (recorderPhase.current !== 'recording') {
      return;
    }
    setMeteringActive(false);
    await recorder.pause();
    recorderPhase.current = 'paused';
  }, [recorder]);

  const resume = useCallback(async () => {
    if (recorderPhase.current !== 'paused') {
      return;
    }
    recorder.record();
    recorderPhase.current = 'recording';
    setMeteringActive(true);
  }, [recorder]);

  const finalize = useCallback(async () => {
    if (finalizePromise.current) {
      return finalizePromise.current;
    }
    if (recorderPhase.current === 'finalized') {
      return finalizedUri.current ?? recorder.uri;
    }
    setMeteringActive(false);

    finalizePromise.current = (async () => {
      let recorderStopped = false;
      if (recorderPhase.current === 'prepared') {
        recorder.record();
        recorderPhase.current = 'recording';
      }
      if (recorderPhase.current === 'recording' || recorderPhase.current === 'paused') {
        await recorder.stop();
        recorderStopped = true;
        recorderPhase.current = 'finalized';
        const recorderUri = recorder.uri;
        if (recorderUri && Platform.OS !== 'web') {
          const source = new File(recorderUri);
          if (source.exists) {
            const directory = new Directory(Paths.document, 'ExpoAudio');
            directory.create({ idempotent: true, intermediates: true });
            finalizedFileSequence.current += 1;
            const destination = new File(
              directory,
              `drop-${Date.now()}-${finalizedFileSequence.current}.m4a`,
            );
            await source.move(destination);
            finalizedUri.current = destination.uri;
          } else {
            finalizedUri.current = recorderUri;
          }
        } else {
          finalizedUri.current = recorderUri;
        }
      }
      if (recorderStopped) {
        await configureAutomaticAudioMode().catch(() => undefined);
      }
      return finalizedUri.current ?? recorder.uri;
    })();

    try {
      return await finalizePromise.current;
    } finally {
      finalizePromise.current = null;
    }
  }, [recorder]);

  const play = useCallback(
    async (uri: string) => {
      try {
        await configureExplicitPlaybackAudioMode();
        if (lastPlayerUri.current !== uri) {
          player.replace(uri);
          lastPlayerUri.current = uri;
        }
        await player.seekTo(0);
        player.play();
        setIsPlaybackPlaying(true);
      } catch (playbackError) {
        await configureAutomaticAudioMode().catch(() => undefined);
        throw playbackError;
      }
    },
    [player],
  );

  const pausePlayback = useCallback(async () => {
    if (!lastPlayerUri.current) {
      return;
    }
    player.pause();
    setIsPlaybackPlaying(false);
    await configureAutomaticAudioMode().catch(() => undefined);
  }, [player]);

  // Unlike `play`, never resets to 0 or touches play/pause state — moves the
  // already-loaded player to an arbitrary position whether it's currently
  // playing or paused, for the post-record waveform's scrub gesture.
  const seekToSeconds = useCallback(
    async (seconds: number) => {
      if (!lastPlayerUri.current) {
        return;
      }
      const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
      await player.seekTo(clamped);
    },
    [player],
  );

  const stopPlayback = useCallback(async () => {
    if (!lastPlayerUri.current) {
      return;
    }
    try {
      player.pause();
      setIsPlaybackPlaying(false);
      await Promise.resolve(player.seekTo(0)).catch(() => undefined);
      player.remove();
      lastPlayerUri.current = null;
      setError(null);
      await configureAutomaticAudioMode().catch(() => undefined);
    } catch {
      throw new Error('Unable to stop saved take playback. Your saved take is still available.');
    }
  }, [player]);

  const releaseBlobUri = useCallback((uri: string) => {
    if (Platform.OS !== 'web' || !uri.startsWith('blob:') || releasedBlobUris.current.has(uri)) {
      return;
    }
    releasedBlobUris.current.add(uri);
    URL.revokeObjectURL(uri);
  }, []);

  const deleteRecording = useCallback(async (uri: string) => {
    if (deletedUris.current.has(uri)) {
      return;
    }
    const pendingDelete = deletePromises.current.get(uri);
    if (pendingDelete) {
      return pendingDelete;
    }

    const deletePromise = (async () => {
      if (lastPlayerUri.current === uri) {
        await stopPlayback();
      }
      if (Platform.OS === 'web') {
        releaseBlobUri(uri);
        deletedUris.current.add(uri);
        return;
      }
      await new File(uri).delete();
      deletedUris.current.add(uri);
    })();

    deletePromises.current.set(uri, deletePromise);
    try {
      await deletePromise;
    } finally {
      deletePromises.current.delete(uri);
    }
  }, [releaseBlobUri, stopPlayback]);

  const discardTransientRecording = useCallback(async () => {
    setMeteringActive(false);
    if (discardPromise.current) {
      return discardPromise.current;
    }

    discardPromise.current = (async () => {
      const wasPrepared = recorderPhase.current === 'prepared';
      const uri = wasPrepared ? null : await finalize();
      if (wasPrepared) {
        await configureAutomaticAudioMode().catch(() => undefined);
      }
      if (uri && !retainedUris.current.has(uri)) {
        await deleteRecording(uri);
      }
      recorderPhase.current = 'idle';
      finalizedUri.current = null;
    })();

    try {
      await discardPromise.current;
    } finally {
      discardPromise.current = null;
    }
  }, [deleteRecording, finalize]);

  const retainFinalizedRecording = useCallback((uri: string) => {
    retainedUris.current.add(uri);
  }, []);

  const releaseRetainedRecording = useCallback((uri: string) => {
    retainedUris.current.delete(uri);
  }, []);

  const reset = useCallback(() => {
    setMeteringActive(false);
    recorderPhase.current = 'idle';
    finalizedUri.current = null;
    finalizePromise.current = null;
    discardPromise.current = null;
  }, []);

  useEffect(() => () => {
    void (async () => {
      const playerUri = lastPlayerUri.current;
      let playbackReleased = !playerUri;
      if (playerUri) {
        try {
          await stopPlayback();
          playbackReleased = true;
        } catch {
          // Keep the active playback URI unreleased if the player cannot be stopped safely.
        }
      }
      if (recorderPhase.current !== 'idle') {
        await discardTransientRecording().catch(() => undefined);
      }
      if (Platform.OS === 'web') {
        for (const uri of retainedUris.current) {
          if (uri !== playerUri || playbackReleased) {
            releaseBlobUri(uri);
          }
        }
      }
    })();
  }, [discardTransientRecording, releaseBlobUri, stopPlayback]);

  const deleteRetainedRecording = useCallback(async (uri: string) => {
    releaseRetainedRecording(uri);
    await deleteRecording(uri);
    if (finalizedUri.current === uri) {
      reset();
    }
  }, [deleteRecording, releaseRetainedRecording, reset]);

  return {
    permissionGranted,
    isRecording: recorderState.isRecording,
    mediaServicesDidReset: recorderState.mediaServicesDidReset,
    // Only foreground, focused, actively recording screens may display a real sample.
    displayMetering: screenFocused && appForeground && meteringActive && recorderState.isRecording
      ? recorderState.metering ?? null
      : null,
    isPlaybackPlaying,
    playbackPositionSeconds: Number.isFinite(playerStatus.currentTime) ? playerStatus.currentTime : 0,
    playbackDurationSeconds: Number.isFinite(playerStatus.duration) ? playerStatus.duration : 0,
    error,
    uri: recorder.uri,
    requestPermission,
    prepare,
    start,
    pause,
    resume,
    finalize,
    play,
    pausePlayback,
    seekToSeconds,
    stopPlayback,
    deleteRecording: deleteRetainedRecording,
    discardTransientRecording,
    retainFinalizedRecording,
    releaseRetainedRecording,
    reset,
  };
}
