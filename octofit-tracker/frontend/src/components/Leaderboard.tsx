import { CapabilityCard } from './CapabilityCard.js';

type Ranking = { teamName: string; totalPoints: number; rank: number };
type LeaderboardResponse = { leaderboard: Ranking[] };

export default function Leaderboard() {
  return (
    <CapabilityCard<LeaderboardResponse>
      title="Leaderboard"
      description="Compare team point totals."
      path="/api/leaderboard"
      emptyText="No leaderboard scores available."
      getItems={(data) => data.leaderboard ?? []}
      renderItem={(item) => {
        const ranking = item as Ranking;
        return <><strong>#{ranking.rank}</strong> {ranking.teamName} — {ranking.totalPoints} points</>;
      }}
    />
  );
}
