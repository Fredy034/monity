'use client';

import { useCallback, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';

const subscribe = () => () => {};

/**
 * State that starts with a value only the browser knows, such as its storage or its time zone.
 * The server and the hydration use `serverValue`. Pass a stable `read`: a new one reads the device again.
 */
export function useDeviceState<T>(
  serverValue: T,
  read: () => T,
): [value: T, setValue: Dispatch<SetStateAction<T>>, isReady: boolean] {
  const isReady = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [chosen, setChosen] = useState<{ value: T } | null>(null);
  const initialValue = useMemo(() => (isReady ? read() : serverValue), [isReady, read, serverValue]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      setChosen((current) => {
        const previous = current ? current.value : initialValue;
        return { value: typeof action === 'function' ? (action as (previous: T) => T)(previous) : action };
      });
    },
    [initialValue],
  );

  return [chosen ? chosen.value : initialValue, setValue, isReady];
}
