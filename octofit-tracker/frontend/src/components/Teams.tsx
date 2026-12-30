import { useCallback } from 'react';
import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type Team = { name: string; mascot?: string; members?: unknown[] };
type TeamsResponse = { teams: Team[] };

export default function Teams() {
  const loader = useCallback((path: string) => getJson<TeamsResponse>(path), []);

  return (
    <CapabilityCard<TeamsResponse>
      title="Teams"
      description="Manage teams and members."
      path="/api/teams"
      emptyText="No teams available."
      loader={loader}
      getItems={(data) => data.teams ?? []}
      renderItem={(item) => {
        const team = item as Team;
        const memberCount = team.members?.length ?? 0;
        return <><strong>{team.name}</strong>{team.mascot ? ` — ${team.mascot}` : ''} ({memberCount} members)</>;
      }}
    />
  );
}
