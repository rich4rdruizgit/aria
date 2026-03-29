/**
 * ARIA — useEnvironment hook
 *
 * Returns environment state, presence, and habitability index.
 */

import { useEnvironmentStore } from '@/features/environment/stores/environment-store';

export function useEnvironment() {
  const environment = useEnvironmentStore((s) => s.environment);
  const calculateHabitability = useEnvironmentStore((s) => s.calculateHabitability);

  return {
    environment,
    presence: environment.presence,
    weather: environment.weather,
    terrain: environment.terrain,
    light: environment.light,
    habitability: environment.habitability_index,
    calculateHabitability,
  };
}
