import { tokenPairSchema, type TokenPair } from '@cauri/contracts';
import * as SecureStore from 'expo-secure-store';
import type { TokenStore } from './api-client';

const KEY = 'cauri.session';

/**
 * The session's tokens in the Keychain (iOS) or the Keystore (Android), never
 * in plain storage. Anything unreadable is treated as no session.
 */
export const secureTokenStore: TokenStore = {
  async load() {
    try {
      const stored = await SecureStore.getItemAsync(KEY);
      if (stored === null) return null;
      const parsed = tokenPairSchema.safeParse(JSON.parse(stored));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  },
  async save(tokens: TokenPair | null) {
    if (tokens === null) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
  },
};
