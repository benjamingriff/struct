import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { refreshDay, startDay } from '../domain/day.ts';

/** Sample date and time together on minute boundaries and immediately after suspension. */
export function useDay() {
  const [day, setDay] = useState(() => startDay(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const clock = new Date();
      setDay((state) => refreshDay(state, clock));
      timer = setTimeout(refresh, 60_000 - (clock.getTime() % 60_000));
    }
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  return [day, setDay] as const;
}
