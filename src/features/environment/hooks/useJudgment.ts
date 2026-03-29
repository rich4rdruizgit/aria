/**
 * ARIA — useJudgment hook
 *
 * Returns the latest judgment cycle from the event bus.
 */

import { useState, useEffect } from 'react';
import type { JudgmentCycle } from '@/features/environment/types/judgment.types';
import { eventBus } from '@/shared/events/event-bus';

export function useJudgment() {
  const [latestCycle, setLatestCycle] = useState<JudgmentCycle | null>(null);

  useEffect(() => {
    const unsub = eventBus.on('judgment:complete', (event) => {
      setLatestCycle(event.payload.cycle);
    });

    return unsub;
  }, []);

  return {
    cycle: latestCycle,
    selfJudgment: latestCycle?.self_judgment ?? null,
    environmentJudgment: latestCycle?.environment_judgment ?? null,
    userJudgment: latestCycle?.user_judgment ?? null,
  };
}
