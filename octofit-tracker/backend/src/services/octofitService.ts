import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Invalid activity input'), { status: 400 });
  }

  const { userId, teamId, type, minutes } = input as {
    userId?: unknown;
    teamId?: unknown;
    type?: unknown;
    minutes?: unknown;
  };

  if (
    typeof userId !== 'string'
    || typeof teamId !== 'string'
    || !mongoose.isValidObjectId(userId)
    || !mongoose.isValidObjectId(teamId)
    || typeof type !== 'string'
    || type.trim().length === 0
    || typeof minutes !== 'number'
    || !Number.isFinite(minutes)
    || minutes <= 0
  ) {
    throw Object.assign(new Error('Invalid activity input'), { status: 400 });
  }

  const [user, team] = await Promise.all([
    User.findById(userId).lean(),
    Team.findById(teamId).lean(),
  ]);

  if (!user || !team) {
    throw Object.assign(new Error('Activity references a missing user or team'), { status: 404 });
  }

  return Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Invalid team input'), { status: 400 });
  }

  const { name, mascot, members } = input as {
    name?: unknown;
    mascot?: unknown;
    members?: unknown;
  };

  if (
    typeof name !== 'string'
    || name.trim().length === 0
    || typeof mascot !== 'string'
    || mascot.trim().length === 0
  ) {
    throw Object.assign(new Error('Invalid team input'), { status: 400 });
  }

  if (members !== undefined && (!Array.isArray(members) || members.some((member) =>
    typeof member !== 'string' || !mongoose.isValidObjectId(member)))) {
    throw Object.assign(new Error('Invalid team members'), { status: 400 });
  }

  const memberIds = (members as string[] | undefined)?.map((member) => new mongoose.Types.ObjectId(member)) ?? [];
  if (new Set(memberIds.map((memberId) => memberId.toString())).size !== memberIds.length) {
    throw Object.assign(new Error('Duplicate team members'), { status: 400 });
  }

  return mongoose.connection.transaction(async (session) => {
    if (memberIds.length > 0) {
      const foundMembers = await User.find({ _id: { $in: memberIds } }).session(session).lean();
      if (foundMembers.length !== memberIds.length) {
        throw Object.assign(new Error('Team references a missing member'), { status: 404 });
      }
    }

    const [team] = await Team.create([{
      name: name.trim(),
      mascot: mascot.trim(),
      members: memberIds,
    }], { session });

    if (memberIds.length > 0) {
      await Team.updateMany(
        { _id: { $ne: team._id }, members: { $in: memberIds } },
        { $pull: { members: { $in: memberIds } } },
        { session },
      );
      await User.updateMany(
        { _id: { $in: memberIds } },
        { $set: { team: team._id } },
        { session },
      );
    }

    return team;
  });
}

export async function getLeaderboard() {
  const teamTotals = await Activity.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalPoints: number;
  }>([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
  ]);
  const totals = new Map<string, number>();

  for (const { _id: teamId, totalPoints } of teamTotals) {
    totals.set(teamId.toString(), totalPoints);
  }

  const teams = await Team.find().lean();

  const leaderboard = teams
    .map((team) => ({
      teamName: team.name,
      totalPoints: totals.get(team._id.toString()) ?? 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || a.teamName.localeCompare(b.teamName));

  return leaderboard.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));
}

export async function suggestWorkouts(userEmail: string) {
  if (typeof userEmail !== 'string' || userEmail.trim().length === 0) {
    throw Object.assign(new Error('Invalid user email'), { status: 400 });
  }

  const user = await User.findOne({ email: userEmail }).lean();
  if (!user) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }

  const recentActivity = await Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean();
  let focus = user.fitnessGoal;
  const activityDeterminesFocus = recentActivity?.type === 'run'
    || recentActivity?.type === 'cycle'
    || recentActivity?.type === 'strength';

  if (recentActivity?.type === 'run' || recentActivity?.type === 'cycle') {
    focus = 'endurance';
  } else if (recentActivity?.type === 'strength') {
    focus = 'strength';
  }

  const workout = await Workout.findOne({ focus }).lean();
  if (!workout) {
    return [];
  }

  const reason = activityDeterminesFocus
    ? `Matches your ${recentActivity.type} activity`
    : `Matches your ${focus} fitness goal`;

  return [{ ...workout, reason }];
}

export { User };
