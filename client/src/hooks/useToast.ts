import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Хук для тимчасових сповіщень з автоматичним скасуванням попереднього таймера.
 */
export function useToast(durationMs = 3200) {
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearToastTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (msg: string) => {
      clearToastTimer();
      setToastMsg(msg);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setToastMsg(null);
      }, durationMs);
    },
    [clearToastTimer, durationMs],
  );

  useEffect(() => clearToastTimer, [clearToastTimer]);

  return { toastMsg, showToast };
}
