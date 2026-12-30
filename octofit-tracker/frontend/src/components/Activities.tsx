import { useCallback } from 'react';
import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type Activity = { type: string; minutes: number; points: number };
type ActivitiesResponse = { activities: Activity[] };

export default function Activities() {
  const loader = useCallback((path: string) => getJson<ActivitiesResponse>(path), []);

  return (
    <CapabilityCard<ActivitiesResponse>
      title="Activities"
      description="Track student activity minutes and points."
      path="/api/activities"
      emptyText="No activities recorded."
      loader={loader}
      getItems={(data) => data.activities ?? []}
      renderItem={(item) => {
        const activity = item as Activity;
        return <><strong>{activity.type}</strong> — {activity.minutes} minutes, {activity.points} points</>;
      }}
    />
  );
}
