import { CapabilityCard } from './CapabilityCard.js';

type Team = { name: string; mascot?: string; members?: unknown[] };
type TeamsResponse = { teams: Team[] };

export default function Teams() {
  return (
    <CapabilityCard<TeamsResponse>
      title="Teams"
      description="Manage teams and members."
      path="/api/teams"
      emptyText="No teams available."
      getItems={(data) => data.teams ?? []}
      renderItem={(item) => {
        const team = item as Team;
        const memberCount = team.members?.length ?? 0;
        return <><strong>{team.name}</strong>{team.mascot ? ` — ${team.mascot}` : ''} ({memberCount} members)</>;
      }}
    />
  );
}
