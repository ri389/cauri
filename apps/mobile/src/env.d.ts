// Expo's own types (also referenced by the generated, untracked expo-env.d.ts):
// with them, `process.env` is typed on a fresh checkout too.
/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    /** API address of builds for testers and stores (see eas.json). */
    EXPO_PUBLIC_API_URL?: string;
    /** Web site address the app links to. */
    EXPO_PUBLIC_SITE_URL?: string;
  }
}
