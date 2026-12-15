import { describe, expect, it, jest } from '@jest/globals';

jest.mock('./auth-client', () => ({ isSupabaseConfigured: true, supabase: {} }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { signInWithAppleFlow, isAppleCancel } = require('./apple-sign-in') as typeof import('./apple-sign-in');

function deps(overrides: Record<string, unknown> = {}) {
  return {
    isAvailable: jest.fn(async () => true),
    randomNonce: jest.fn(() => 'raw-nonce'),
    sha256Hex: jest.fn(async (v: string) => `hash(${v})`),
    requestCredential: jest.fn(async (_n: string) => ({ identityToken: 'id-token' as string | null })),
    exchangeIdToken: jest.fn(async (_t: string, _n: string) => ({ session: {} as unknown | null, error: null as { message?: string } | null })),
    ...overrides,
  };
}

describe('signInWithAppleFlow', () => {
  it('sends the hashed nonce to Apple and the raw nonce to Supabase', async () => {
    const d = deps();
    await expect(signInWithAppleFlow(d)).resolves.toBe(true);
    expect(d.requestCredential).toHaveBeenCalledWith('hash(raw-nonce)');
    expect(d.exchangeIdToken).toHaveBeenCalledWith('id-token', 'raw-nonce');
  });

  it('treats a cancelled sheet as a quiet no-op', async () => {
    const d = deps({ requestCredential: jest.fn(async () => { throw Object.assign(new Error('x'), { code: 'ERR_REQUEST_CANCELED' }); }) });
    await expect(signInWithAppleFlow(d)).resolves.toBe(false);
    expect(d.exchangeIdToken).not.toHaveBeenCalled();
    expect(isAppleCancel({ code: 'ERR_REQUEST_CANCELED' })).toBe(true);
  });

  it('fails closed without an identity token, unavailable Apple, or a Supabase error', async () => {
    await expect(signInWithAppleFlow(deps({ requestCredential: jest.fn(async () => ({ identityToken: null })) }))).rejects.toThrow(/identity token/);
    await expect(signInWithAppleFlow(deps({ isAvailable: jest.fn(async () => false) }))).rejects.toThrow(/not available/);
    await expect(signInWithAppleFlow(deps({ exchangeIdToken: jest.fn(async () => ({ session: null, error: { message: 'bad nonce' } })) }))).rejects.toThrow('bad nonce');
  });
});
