import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TakeIdentity } from '@/features/quick-read/attempt-identity';

const KEY = '@micdrop/auth/pending-quick-read';
const MAX_AGE_MS = 20 * 60 * 1000;

export type AuthClaimPath = 'anonymous_conversion' | 'existing_sign_in' | null;

export type PendingQuickReadIntent = TakeIdentity & {
  createdAt: number;
  localAudioUri: string;
  preAuthOwnerId: string | null;
};

export async function savePendingQuickReadIntent(
  identity: TakeIdentity,
  localAudioUri: string,
  preAuthOwnerId: string | null,
  now = Date.now(),
) {
  const intent: PendingQuickReadIntent = { ...identity, localAudioUri, preAuthOwnerId, createdAt: now };
  await AsyncStorage.setItem(KEY, JSON.stringify(intent));
  return intent;
}

export async function getPendingQuickReadIntent(now = Date.now()): Promise<PendingQuickReadIntent | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingQuickReadIntent>;
    if (
      typeof parsed.clientAttemptId === 'string' && parsed.clientAttemptId.length > 0 &&
      typeof parsed.quickReadIdempotencyKey === 'string' && parsed.quickReadIdempotencyKey.length > 0 &&
      typeof parsed.localAudioUri === 'string' && parsed.localAudioUri.length > 0 &&
      (parsed.preAuthOwnerId === null || typeof parsed.preAuthOwnerId === 'string') &&
      typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt) &&
      now >= parsed.createdAt && now - parsed.createdAt <= MAX_AGE_MS
    ) return parsed as PendingQuickReadIntent;
  } catch { /* Invalid local state cannot authorize an upload. */ }
  await AsyncStorage.removeItem(KEY);
  return null;
}

export async function clearPendingQuickReadIntent() {
  await AsyncStorage.removeItem(KEY);
}

export function canResumeQuickReadAfterAuth(input: {
  intent: PendingQuickReadIntent | null;
  currentIdentity: TakeIdentity;
  currentAttemptId: string | null;
  recordingCompleted: boolean;
  localAudioUri: string | null;
  claimedAttemptId: string;
  claimedOwnerId: string;
  sessionOwnerId: string | null;
  authPath?: AuthClaimPath;
}) {
  return Boolean(
    input.intent &&
    input.intent.clientAttemptId === input.currentIdentity.clientAttemptId &&
    input.intent.quickReadIdempotencyKey === input.currentIdentity.quickReadIdempotencyKey &&
    input.intent.localAudioUri === input.localAudioUri &&
    (input.intent.preAuthOwnerId === null || input.intent.preAuthOwnerId === input.claimedOwnerId || input.authPath === 'existing_sign_in') &&
    input.currentAttemptId === input.intent.clientAttemptId &&
    input.recordingCompleted &&
    input.localAudioUri &&
    input.claimedAttemptId &&
    input.claimedOwnerId &&
    input.claimedOwnerId === input.sessionOwnerId
  );
}
