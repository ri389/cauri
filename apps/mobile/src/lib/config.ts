import Constants from 'expo-constants';

/** The API's port in development (docker-compose and `pnpm dev`). */
const DEV_API_PORT = 4580;

/**
 * Where the API answers. Builds for testers and stores set EXPO_PUBLIC_API_URL
 * (see eas.json); in development, the API runs on the computer serving the
 * app, whose address Expo knows (the phone reaches it over Wi-Fi).
 */
export function apiBaseUrl(): string {
  // Written out in full: Expo inlines EXPO_PUBLIC_ variables at build time.
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return `${configured.replace(/\/+$/, '')}/api/v1`;
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:${DEV_API_PORT}/api/v1`;
}

/** The web site, for pages the app links to (À propos, invitations). */
export function siteUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:3580`;
}

/** The invitation link members open: the web page, which also works without the app. */
export function invitationUrl(code: string): string {
  return `${siteUrl()}/rejoindre/${code}`;
}
