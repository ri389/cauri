import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json, plus one setting that depends on the build: Android refuses plain
 * HTTP unless told otherwise. A test build that calls an API on the local
 * network (http://) allows it; a build that calls an HTTPS API keeps it off.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const plainHttp = process.env.EXPO_PUBLIC_API_URL?.startsWith('http://') ?? false;
  return {
    ...(config as ExpoConfig),
    plugins: [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: plainHttp } }],
    ],
  };
};
