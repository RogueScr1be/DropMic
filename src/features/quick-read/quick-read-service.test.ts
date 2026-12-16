import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { FunctionsHttpError } from '@supabase/supabase-js';

/* eslint-disable import/first */

jest.mock('@/features/auth/auth-client', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: jest.fn(),
    },
    rpc: jest.fn(),
    storage: {
      from: jest.fn(),
    },
    functions: {
      invoke: jest.fn(),
    },
  },
}));

import { supabase } from '@/features/auth/auth-client';
import { QuickReadServiceError, startQuickRead } from './quick-read-service';

const mockedSupabase = supabase as any;

describe('Quick Read service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects anonymous sessions before creating an analysis run', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: true } } },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({ code: 'permanent_account_required' });
    expect(mockedSupabase.rpc).not.toHaveBeenCalled();
  });

  it('returns the validated structured result after upload and analysis', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'requested' },
      error: null,
    });
    const upload = jest.fn() as any;
    upload.mockResolvedValue({ data: { path: 'source.wav' }, error: null });
    mockedSupabase.storage.from.mockReturnValue({ upload });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: {
        status: 'completed',
        result: {
          clarity: 0.8,
          structure: 0.7,
          specificity: 0.6,
          concision: 0.9,
          strength: 'Clear opening.',
          improvement: 'Add one example.',
          nextDrill: 'Answer with one example and a closing sentence.',
        },
      },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).resolves.toMatchObject({ runId: 'run-1', result: { clarity: 0.8 } });
  });

  it('does not upload again when the idempotent run is already completed', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: {
        status: 'completed',
        result: {
          clarity: 0.8,
          structure: 0.7,
          specificity: 0.6,
          concision: 0.9,
          strength: 'Clear opening.',
          improvement: 'Add one example.',
          nextDrill: 'Answer with one example and a closing sentence.',
        },
      },
      error: null,
    });

    await startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    });
    expect(mockedSupabase.storage.from).not.toHaveBeenCalled();
    expect(mockedSupabase.functions.invoke).toHaveBeenCalledWith('quick-read', {
      body: { runId: 'run-1', resultContractVersion: 'dropmic-rubric-v2' },
    });
  });

  it('marks an explicit failed-run retry without creating another run or uploading audio again', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'failed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: { status: 'failed', error: 'retry_not_available' },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'file:///saved-drop.m4a',
      audioExtension: 'm4a',
      idempotencyKey: 'key-1',
      retryFailed: true,
    })).rejects.toMatchObject({ code: 'retry_not_available' });

    expect(mockedSupabase.rpc).toHaveBeenCalledTimes(1);
    expect(mockedSupabase.storage.from).not.toHaveBeenCalled();
    expect(mockedSupabase.functions.invoke).toHaveBeenCalledWith('quick-read', {
      body: { runId: 'run-1', resultContractVersion: 'dropmic-rubric-v2', retryFailed: true },
    });
  });

  it('does not expose an arbitrary function error string as a client code', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: {
        status: 'failed',
        error: 'private transcript excerpt: SENTINEL_PRIVATE_TEXT_71f3',
      },
      error: null,
    });

    let caught: unknown;
    try {
      await startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(QuickReadServiceError);
    expect(caught).toMatchObject({ code: 'analysis_failed' });
    expect((caught as Error).message).not.toContain('SENTINEL_PRIVATE_TEXT_71f3');
  });

  it('preserves an allowlisted Quick Read failure code for the existing friendly message', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: { status: 'failed', error: 'invalid_model_schema' },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({
      code: 'invalid_model_schema',
      message: 'Quick Read could not validate the feedback. Your recording was kept for retry.',
    });
  });

  it.each([
    ['provider_timeout', 'The analysis timed out. Your recording will be deleted automatically.'],
    ['provider_transport', 'The analysis lost its connection. Your recording will be deleted automatically.'],
  ])('tells the speaker why a %s failure stopped, without claiming they are offline', async (code, message) => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({ data: { status: 'failed', error: code }, error: null });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({ code, message });
  });

  it('gives silent audio a new-take recovery path without authorizing a retry', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: { status: 'failed', error: 'empty_transcription', retryAvailable: true },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({
      code: 'empty_transcription',
      message: 'We could not hear speech in that recording. Make a new Drop and speak while the live meter moves, then choose Upload again. Your saved Drop remains on this device.',
      retryAvailable: false,
    });
  });

  it('reads the safe failure code from an HTTP error response body', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    const context = {
      status: 422,
      json: jest.fn(async () => ({ status: 'failed', error: 'invalid_model_schema', retryAvailable: true })),
    };
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(context),
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({
      code: 'invalid_model_schema',
      message: 'Quick Read could not validate the feedback. Your recording was kept for retry.',
      retryAvailable: true,
    });
    expect(context.json).toHaveBeenCalledTimes(1);
  });

  it('marks a lost same-run retry response for status checking without authorizing another retry', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'failed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({ data: null, error: new Error('response lost') });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'file:///saved-drop.m4a',
      audioExtension: 'm4a',
      idempotencyKey: 'key-1',
      retryFailed: true,
    })).rejects.toMatchObject({
      code: 'retry_status_unknown',
      retryAvailable: false,
      retryStatusUnknown: true,
    });
    expect(mockedSupabase.storage.from).not.toHaveBeenCalled();
  });

  it('does not expose an arbitrary function error string as a client code', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: {
        status: 'failed',
        error: 'private transcript excerpt: SENTINEL_PRIVATE_TEXT_71f3',
      },
      error: null,
    });

    let caught: unknown;
    try {
      await startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(QuickReadServiceError);
    expect(caught).toMatchObject({ code: 'analysis_failed' });
    expect((caught as Error).message).not.toContain('SENTINEL_PRIVATE_TEXT_71f3');
  });

  it('preserves an allowlisted Quick Read failure code for the existing friendly message', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: { status: 'failed', error: 'invalid_model_schema' },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({
      code: 'invalid_model_schema',
      message: 'Quick Read could not validate the feedback. Your recording was kept for retry.',
      retryAvailable: false,
    });
  });

  it('accepts retry eligibility only as a literal server boolean', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: { status: 'failed', error: 'invalid_model_schema', retryAvailable: 'true' },
      error: null,
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({ retryAvailable: false });
  });

  it('reads the safe failure code from an HTTP error response body', async () => {
    mockedSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { is_anonymous: false } } },
      error: null,
    });
    mockedSupabase.rpc.mockResolvedValue({
      data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
      error: null,
    });
    const context = {
      status: 422,
      json: jest.fn(async () => ({ status: 'failed', error: 'invalid_model_schema' })),
    };
    mockedSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(context),
    });

    await expect(startQuickRead({
      attemptId: 'attempt-1',
      audioUri: 'blob:local',
      audioExtension: 'wav',
      idempotencyKey: 'key-1',
    })).rejects.toMatchObject({
      code: 'invalid_model_schema',
      message: 'Quick Read could not validate the feedback. Your recording was kept for retry.',
    });
    expect(context.json).toHaveBeenCalledTimes(1);
  });

  describe('onStage', () => {
    it('reports preparing then uploading then waiting, in order, for a fresh upload', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: { user: { is_anonymous: false } } },
        error: null,
      });
      mockedSupabase.rpc.mockResolvedValue({
        data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'requested' },
        error: null,
      });
      const upload = jest.fn() as any;
      upload.mockResolvedValue({ data: { path: 'source.wav' }, error: null });
      mockedSupabase.storage.from.mockReturnValue({ upload });
      mockedSupabase.functions.invoke.mockResolvedValue({
        data: {
          status: 'completed',
          result: {
            clarity: 0.8, structure: 0.7, specificity: 0.6, concision: 0.9,
            strength: 'Clear opening.', improvement: 'Add one example.', nextDrill: 'Answer with one example.',
          },
        },
        error: null,
      });
      const stages: string[] = [];

      await startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
        onStage: (stage) => stages.push(stage),
      });

      expect(stages).toEqual(['preparing', 'uploading', 'waiting']);
    });

    it('never reports uploading for an idempotent completed run or a failed-run retry', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: { user: { is_anonymous: false } } },
        error: null,
      });
      mockedSupabase.rpc.mockResolvedValue({
        data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
        error: null,
      });
      mockedSupabase.functions.invoke.mockResolvedValue({
        data: {
          status: 'completed',
          result: {
            clarity: 0.8, structure: 0.7, specificity: 0.6, concision: 0.9,
            strength: 'Clear opening.', improvement: 'Add one example.', nextDrill: 'Answer with one example.',
          },
        },
        error: null,
      });
      const stages: string[] = [];

      await startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
        onStage: (stage) => stages.push(stage),
      });

      expect(stages).toEqual(['preparing', 'waiting']);
      expect(mockedSupabase.storage.from).not.toHaveBeenCalled();
    });

    it('never lets a throwing callback change the request outcome or skip a later stage', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: { user: { is_anonymous: false } } },
        error: null,
      });
      mockedSupabase.rpc.mockResolvedValue({
        data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'requested' },
        error: null,
      });
      const upload = jest.fn() as any;
      upload.mockResolvedValue({ data: { path: 'source.wav' }, error: null });
      mockedSupabase.storage.from.mockReturnValue({ upload });
      mockedSupabase.functions.invoke.mockResolvedValue({
        data: {
          status: 'completed',
          result: {
            clarity: 0.8, structure: 0.7, specificity: 0.6, concision: 0.9,
            strength: 'Clear opening.', improvement: 'Add one example.', nextDrill: 'Answer with one example.',
          },
        },
        error: null,
      });
      const stages: string[] = [];

      await expect(startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
        onStage: (stage) => {
          stages.push(stage);
          throw new Error('presentation callback failed');
        },
      })).resolves.toMatchObject({ runId: 'run-1' });

      expect(stages).toEqual(['preparing', 'uploading', 'waiting']);
    });

    it('is optional: a caller that omits it is never required to observe a stage', async () => {
      mockedSupabase.auth.getSession.mockResolvedValue({
        data: { session: { user: { is_anonymous: false } } },
        error: null,
      });
      mockedSupabase.rpc.mockResolvedValue({
        data: { id: 'run-1', audio_object_path: 'quick-read/user/attempt/source.wav', status: 'completed' },
        error: null,
      });
      mockedSupabase.functions.invoke.mockResolvedValue({
        data: {
          status: 'completed',
          result: {
            clarity: 0.8, structure: 0.7, specificity: 0.6, concision: 0.9,
            strength: 'Clear opening.', improvement: 'Add one example.', nextDrill: 'Answer with one example.',
          },
        },
        error: null,
      });

      await expect(startQuickRead({
        attemptId: 'attempt-1',
        audioUri: 'blob:local',
        audioExtension: 'wav',
        idempotencyKey: 'key-1',
      })).resolves.toMatchObject({ runId: 'run-1' });
    });
  });
});
