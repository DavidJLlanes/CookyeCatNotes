import { useEffect, useState } from 'react';

export type Daypart = 'morning' | 'afternoon' | 'evening' | 'night';

export function daypartOf(date: Date): Daypart {
  const h = date.getHours();
  if (h >= 6 && h < 13) return 'morning';
  if (h >= 13 && h < 20) return 'afternoon';
  if (h >= 20 && h < 23) return 'evening';
  return 'night';
}

/** Current part of the day, refreshed every minute. */
export function useDaypart(): Daypart {
  const [part, setPart] = useState(() => daypartOf(new Date()));
  useEffect(() => {
    const id = setInterval(() => setPart(daypartOf(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return part;
}
