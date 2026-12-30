import { useCallback } from 'react';
import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type Suggestion = { title: string; reason?: string; minutes?: number; difficulty?: string };
type WorkoutsResponse = { suggestions: Suggestion[] };

export default function Workouts() {
  const userEmail = 'mona@example.com';
  const loader = useCallback((path: string) => getJson<WorkoutsResponse>(path), []);

  return (
    <CapabilityCard<WorkoutsResponse>
      title="Workout suggestions"
      description="Recommend workouts from activity patterns."
      path={`/api/workouts/suggestions/${encodeURIComponent(userEmail)}`}
      emptyText="No workout suggestions available."
      loader={loader}
      getItems={(data) => data.suggestions ?? []}
      renderItem={(item) => {
        const suggestion = item as Suggestion;
        return <><strong>{suggestion.title}</strong>{suggestion.reason ? ` — ${suggestion.reason}` : ''}</>;
      }}
    />
  );
}
