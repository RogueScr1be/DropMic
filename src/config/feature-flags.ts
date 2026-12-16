/** Recording Stage Mode (dark full-bleed recording screen) and the Home Solari bezel layout. Set false to fall back to the previous screens. */
export const USE_STAGE_MODE_V2 = true;

/** Post-record inline waveform player and the de-escalated Delete Drop control. Set false to fall back to the plain Play/Retry/Delete buttons. */
export const USE_AUTH_HANDOFF_V2 = true;

/**
 * Sign in with Apple on the existing-account "Sign In" step. OFF until the Apple
 * Developer capability, the Supabase Apple provider and a native rebuild exist
 * (see docs/sign-in-with-apple.md). Never offered for anonymous-account conversion:
 * `signInWithIdToken` creates a different Supabase user, which would break the
 * same-user conversion contract.
 */
export const USE_APPLE_SIGN_IN = false;

/** iPad Welcome stage (centered 720pt stage, lit Solari housing, choreographed entrance). Phones keep the classic Welcome. Set false to roll back. */
export const USE_WELCOME_V2 = true;
