# Sign in with Apple (built, OFF by default)

Flag: `USE_APPLE_SIGN_IN` in `src/config/feature-flags.ts` (currently `false`). When on, a "Sign in with Apple" button appears on the existing-account **Sign In** step only.

Scope limit: Apple sign-in calls `signInWithIdToken`, which yields a *different* Supabase user than the anonymous one. It must not be offered for anonymous-to-email conversion (CLAUDE.md: preserve the anonymous user through `updateUser`). A post-record Drop therefore still needs email-code sign-up.

Manual steps before turning the flag on:
1. Apple Developer: enable "Sign In with Apple" on App ID `com.prentisswhitley.dropmic`.
2. Supabase Auth: enable the Apple provider and add the bundle ID as an authorized client ID.
3. `app.json`: add `"expo-apple-authentication"` to `plugins` and `"usesAppleSignIn": true` to `ios` (deliberately not added yet: it changes the provisioning profile and would break builds until step 1 is done).
4. Regenerate `ios/` and rebuild the dev client / EAS build; test on a real device (the simulator needs an Apple ID signed in).
