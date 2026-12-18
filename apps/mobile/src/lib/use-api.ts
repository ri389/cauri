import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { api, errorMessage } from './api';

export interface ApiData<T> {
  data: T | undefined;
  /** French message of the last failure, when nothing could be shown. */
  error: string | undefined;
  /** First load, nothing to show yet. */
  loading: boolean;
  /** Pull to refresh in progress. */
  refreshing: boolean;
  refresh(): Promise<void>;
}

/**
 * Loads a screen's data, again each time the screen comes back into view
 * (after a payment, the home screen is up to date). What was loaded stays
 * on screen while it reloads.
 */
export function useLoader<T>(
  /** What is loaded: a new key loads again. Null: nothing to load (yet). */
  key: string | null,
  loader: () => Promise<T>,
): ApiData<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);
  // The loader of the last render: the key says when the data changes.
  const loaderRef = useRef(loader);
  useLayoutEffect(() => {
    loaderRef.current = loader;
  });

  const load = useCallback(async () => {
    const call = ++latest.current;
    if (key === null) return;
    try {
      const result = await loaderRef.current();
      if (call !== latest.current) return;
      setData(result);
      setError(undefined);
    } catch (caught) {
      if (call === latest.current) setError(errorMessage(caught));
    }
  }, [key]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { data, error, loading: data === undefined && error === undefined, refreshing, refresh };
}

/** One API resource, loaded as `useLoader` does. */
export function useApi<S extends z.ZodType>(
  /** Null: nothing to load (yet), e.g. data that depends on other data. */
  path: `/${string}` | null,
  schema: S,
): ApiData<z.output<S>> {
  return useLoader(path, () => api.request(path ?? '/', { schema }));
}
