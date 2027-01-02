'use client';

import { useEffect } from 'react';

/** Loads on mount and whenever `load` changes. It waits for the effects to finish, so they never set state. */
export function useLoadEffect(load: () => Promise<void>, isEnabled = true) {
  useEffect(() => {
    if (!isEnabled) return;
    let isCurrent = true;
    queueMicrotask(() => {
      if (isCurrent) void load();
    });
    return () => {
      isCurrent = false;
    };
  }, [isEnabled, load]);
}
