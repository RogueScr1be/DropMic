import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AppState, Platform } from 'react-native';
import { setAudioModeAsync } from 'expo-audio';

import {
  AUTOMATIC_AUDIO_MODE,
  EXPLICIT_PLAYBACK_AUDIO_MODE,
  RECORDING_AUDIO_MODE,
} from '@/features/audio/audio-mode';
import { useLocalAudioRecorder } from './use-local-audio-recorder';

const mockRecorder = {
  pause: jest.fn<() => Promise<void>>(),
  prepareToRecordAsync: jest.fn<() => Promise<void>>(),
  record: jest.fn<() => void>(),
  stop: jest.fn<() => Promise<void>>(),
  uri: 'file:///drop.m4a',
};

const mockPlayer = {
  pause: jest.fn(),
  play: jest.fn(),
  replace: jest.fn(),
  remove: jest.fn(),
  seekTo: jest.fn<() => Promise<void>>(),
};

const mockDeleteFile = jest.fn<() => Promise<void>>();
const mockMoveFile = jest.fn<() => Promise<void>>();
const mockCreateDirectory = jest.fn();
const originalRevokeObjectURL = URL.revokeObjectURL;
const originalPlatformOS = Platform.OS;

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  getRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => mockPlayer),
  useAudioPlayerStatus: jest.fn(() => ({ playing: false })),
  useAudioRecorder: jest.fn(() => mockRecorder),
  useAudioRecorderState: jest.fn(() => ({ isRecording: false, mediaServicesDidReset: false })),
}));

jest.mock('expo-file-system', () => ({
  Directory: jest.fn().mockImplementation(() => ({
    create: mockCreateDirectory,
    uri: 'file:///documents/ExpoAudio',
  })),
  File: jest.fn().mockImplementation((...uris: unknown[]) => ({
    delete: mockDeleteFile,
    exists: true,
    move: mockMoveFile,
    uri: `${uris[0] && typeof uris[0] === 'object' && 'uri' in uris[0] ? uris[0].uri : uris[0]}${uris.length > 1 ? `/${uris.slice(1).join('/')}` : ''}`,
  })),
  Paths: { document: 'file:///documents' },
}));

function Harness({ expose, focused = true }: { expose: (api: ReturnType<typeof useLocalAudioRecorder>) => void; focused?: boolean }) {
  const api = useLocalAudioRecorder(focused);
  expose(api);
  return null;
}

describe('useLocalAudioRecorder', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRecorder.uri = 'file:///drop.m4a';
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: originalRevokeObjectURL });
  });

  it('uses one recorder object across pause and resume before finalizing one file', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.start();
      await api.pause();
      await api.resume();
      await api.finalize();
    });

    expect(mockRecorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
    expect(mockRecorder.record).toHaveBeenCalledTimes(2);
    expect(mockRecorder.pause).toHaveBeenCalledTimes(1);
    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenNthCalledWith(1, RECORDING_AUDIO_MODE);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(AUTOMATIC_AUDIO_MODE);
    expect(await api.finalize()).toMatch(/file:\/\/\/documents\/ExpoAudio\/drop-.*\.m4a/);
    expect(mockRecorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
  });

  it('moves each finalized native recording to a unique document file', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    let uri: string | null = null;
    await act(async () => {
      await api.prepare();
      await api.start();
      uri = await api.finalize();
    });

    expect(mockCreateDirectory).toHaveBeenCalledWith({ idempotent: true, intermediates: true });
    expect(mockMoveFile).toHaveBeenCalledTimes(1);
    expect(uri).toContain('file:///documents/ExpoAudio/drop-');
    expect(uri).toMatch(/\.m4a$/);
  });

  it('loads the finalized URI into the player before playback', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    let uri: string | null = null;
    await act(async () => {
      await api.prepare();
      await api.start();
      uri = await api.finalize();
      await api.play(uri as string);
    });

    expect(uri).toMatch(/file:\/\/\/documents\/ExpoAudio\/drop-.*\.m4a/);
    expect(mockPlayer.replace).toHaveBeenCalledWith(uri);
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(0);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith(EXPLICIT_PLAYBACK_AUDIO_MODE);
  });

  it('seeks to an arbitrary position without touching play/pause state, for the waveform scrubber', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    let uri: string | null = null;
    await act(async () => {
      await api.prepare();
      await api.start();
      uri = await api.finalize();
      await api.play(uri as string);
    });
    mockPlayer.seekTo.mockClear();
    mockPlayer.play.mockClear();
    mockPlayer.pause.mockClear();

    await act(async () => {
      await api.seekToSeconds(12.5);
    });

    expect(mockPlayer.seekTo).toHaveBeenCalledWith(12.5);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    expect(mockPlayer.pause).not.toHaveBeenCalled();
  });

  it('clamps a negative or non-finite seek target to 0', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    let uri: string | null = null;
    await act(async () => {
      await api.prepare();
      await api.start();
      uri = await api.finalize();
      await api.play(uri as string);
    });
    mockPlayer.seekTo.mockClear();

    await act(async () => {
      await api.seekToSeconds(-4);
    });
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(0);

    await act(async () => {
      await api.seekToSeconds(Number.NaN);
    });
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(0);
  });

  it('does nothing when seeking before any take has been loaded for playback', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.seekToSeconds(5);
    });

    expect(mockPlayer.seekTo).not.toHaveBeenCalled();
  });

  it('stops and releases retained playback before returning to the board', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.play('file:///drop.m4a');
      await api.stopPlayback();
    });

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(0);
    expect(mockPlayer.remove).toHaveBeenCalledTimes(1);
    expect(mockPlayer.replace).toHaveBeenCalledWith('file:///drop.m4a');
    expect(mockPlayer.replace).not.toHaveBeenCalledWith(null);
    expect(setAudioModeAsync).toHaveBeenCalledWith(EXPLICIT_PLAYBACK_AUDIO_MODE);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(AUTOMATIC_AUDIO_MODE);
  });

  it('does not block finalization when automatic-mode restoration fails', async () => {
    jest.mocked(setAudioModeAsync).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('mode restore failed'));
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    let uri: string | null = null;
    await act(async () => {
      await api.prepare();
      await api.start();
      uri = await api.finalize();
    });

    expect(uri).toMatch(/file:\/\/\/documents\/ExpoAudio\/drop-.*\.m4a/);
    expect(setAudioModeAsync).toHaveBeenLastCalledWith(AUTOMATIC_AUDIO_MODE);
  });

  it('stops retained playback before deleting the local file', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.play('file:///drop.m4a');
      await api.deleteRecording('file:///drop.m4a');
    });

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockPlayer.remove).toHaveBeenCalledTimes(1);
    expect(mockPlayer.replace).not.toHaveBeenCalledWith(null);
    expect(mockDeleteFile).toHaveBeenCalledTimes(1);
    expect(mockPlayer.pause.mock.invocationCallOrder[0]).toBeLessThan(mockDeleteFile.mock.invocationCallOrder[0]);
  });

  it('preserves a retained file when playback cleanup fails', async () => {
    mockPlayer.remove.mockImplementationOnce(() => {
      throw new Error('native cleanup failed');
    });
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.play('file:///drop.m4a');
      await expect(api.deleteRecording('file:///drop.m4a')).rejects.toThrow(
        'Unable to stop saved take playback. Your saved take is still available.',
      );
    });

    expect(mockDeleteFile).not.toHaveBeenCalled();
  });

  it('dedupes overlapping finalization and deletion during transient discard', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.start();
      await Promise.all([api.discardTransientRecording(), api.discardTransientRecording()]);
    });

    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(mockDeleteFile).toHaveBeenCalledTimes(1);
  });

  it('does not finalize a prepared recorder that never started', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.discardTransientRecording();
    });

    expect(mockRecorder.record).not.toHaveBeenCalled();
    expect(mockRecorder.stop).not.toHaveBeenCalled();
    expect(mockDeleteFile).not.toHaveBeenCalled();
  });

  it('revokes a replaced web recording exactly once after playback stops', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    mockRecorder.uri = 'blob:replaced';
    const revokeObjectURL = URL.revokeObjectURL as jest.Mock;
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.play('blob:replaced');
      await api.deleteRecording('blob:replaced');
      await api.deleteRecording('blob:replaced');
    });

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockPlayer.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(mockPlayer.remove.mock.invocationCallOrder[0]).toBeLessThan(revokeObjectURL.mock.invocationCallOrder[0]);
  });

  it('keeps an active web playback URL when player cleanup fails, then revokes on retry', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    const revokeObjectURL = URL.revokeObjectURL as jest.Mock;
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.play('blob:failed-cleanup');
      mockPlayer.remove.mockImplementationOnce(() => {
        throw new Error('native cleanup failed');
      });
      await expect(api.deleteRecording('blob:failed-cleanup')).rejects.toThrow(
        'Unable to stop saved take playback. Your saved take is still available.',
      );
    });

    expect(revokeObjectURL).not.toHaveBeenCalled();

    await act(async () => {
      await api.deleteRecording('blob:failed-cleanup');
    });

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:failed-cleanup');
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('releases a retained web recording once on unmount after playback cleanup', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    mockRecorder.uri = 'blob:retained';
    const revokeObjectURL = URL.revokeObjectURL as jest.Mock;
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.start();
      const uri = await api.finalize();
      api.retainFinalizedRecording(uri as string);
      await api.play(uri as string);
    });
    await act(async () => {
      renderer.unmount();
      await Promise.resolve();
    });

    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
    expect(mockPlayer.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:retained');
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('revokes an abandoned active web recording once on unmount', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    mockRecorder.uri = 'blob:abandoned';
    const revokeObjectURL = URL.revokeObjectURL as jest.Mock;
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.start();
      renderer.unmount();
      await Promise.resolve();
    });

    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:abandoned');
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('retains a finalized completed file until explicit deletion', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    act(() => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });

    await act(async () => {
      await api.prepare();
      await api.start();
      const uri = await api.finalize();
      api.retainFinalizedRecording(uri as string);
      await api.discardTransientRecording();
      await api.deleteRecording(uri as string);
    });

    expect(mockDeleteFile).toHaveBeenCalledTimes(1);
  });

  it('shows a real sample only during focused foreground recording, clearing it on pause, blur, and background', async () => {
    const { useAudioRecorder, useAudioRecorderState } = jest.requireMock<typeof import('expo-audio')>('expo-audio');
    const metering = { isRecording: true, mediaServicesDidReset: false, metering: -18.5 };
    const meteringMock = useAudioRecorderState as jest.Mock;
    meteringMock.mockReturnValue(metering);
    let onAppStateChange: ((state: 'active' | 'background' | 'inactive') => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      onAppStateChange = listener as typeof onAppStateChange;
      return { remove: jest.fn() };
    });
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    let renderer!: ReturnType<typeof create>;
    await act(async () => {
      renderer = create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });
    act(() => { onAppStateChange?.('active'); });

    expect(useAudioRecorder).toHaveBeenCalledWith(
      expect.objectContaining({ isMeteringEnabled: true }),
      expect.any(Function),
    );
    expect(api.displayMetering).toBeNull();
    await act(async () => { await api.prepare(); await api.start(); });
    expect(api.displayMetering).toBe(-18.5);
    act(() => { renderer.update(<Harness focused={false} expose={(nextApi) => { api = nextApi; }} />); });
    expect(api.displayMetering).toBeNull();
    act(() => { renderer.update(<Harness focused expose={(nextApi) => { api = nextApi; }} />); });
    expect(api.displayMetering).toBe(-18.5);
    await act(async () => { await api.pause(); });
    expect(api.displayMetering).toBeNull();
    await act(async () => { await api.resume(); });
    expect(api.displayMetering).toBe(-18.5);
    act(() => { onAppStateChange?.('background'); });
    expect(api.displayMetering).toBeNull();
    act(() => { onAppStateChange?.('active'); });
    expect(api.displayMetering).toBeNull();
    await act(async () => { await api.finalize(); });
    expect(api.displayMetering).toBeNull();
    meteringMock.mockReturnValue({ isRecording: false, mediaServicesDidReset: false });
  });

  it('never reports a fabricated level: no sample yet reads as null, not 0 or undefined', async () => {
    let api!: ReturnType<typeof useLocalAudioRecorder>;
    await act(async () => {
      create(<Harness expose={(nextApi) => { api = nextApi; }} />);
    });
    expect(api.displayMetering).toBeNull();
  });
});
