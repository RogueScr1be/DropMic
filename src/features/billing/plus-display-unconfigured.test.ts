import { describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

jest.mock('@/features/auth/auth-client', () => ({
  isSupabaseConfigured: false,
  supabase: null,
}));

import { subscribeToPlusDisplaySession } from './plus-display';

describe('subscribeToPlusDisplaySession with no Supabase client configured', () => {
  it('does not confirm an owner when the backend is unavailable', () => {
    const onChange = jest.fn();
    const onUnavailable = jest.fn();
    const unsubscribe = subscribeToPlusDisplaySession(onChange, onUnavailable);

    expect(onChange).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(() => unsubscribe()).not.toThrow();
  });
});
