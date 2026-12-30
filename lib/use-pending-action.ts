'use client';

import { useCallback, useRef, useState } from 'react';

/** Runs one action at a time. The ref stops a double tap that lands before React disables the button. */
export function usePendingAction() {
  const isRunningRef = useRef(false);
  const [isPending, setIsPending] = useState(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setIsPending(true);
    try {
      await action();
    } finally {
      isRunningRef.current = false;
      setIsPending(false);
    }
  }, []);

  return { isPending, run };
}
