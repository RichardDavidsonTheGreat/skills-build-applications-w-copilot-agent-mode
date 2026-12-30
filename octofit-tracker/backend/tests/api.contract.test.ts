import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Activity, Team, User, Workout } from '../src/models/index.js';

let mongo: MongoMemoryReplSet;
const app = createApp();

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
}, 60_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Activity.deleteMany({}), Team.deleteMany({}), User.deleteMany({}), Workout.deleteMany({})]);
});

async function createUserAndTeam(name: string, email: string, mascot: string, teamName = `${name} team`) {
  const team = await Team.create({ name: teamName, mascot, members: [] });
  const user = await User.create({ name, email, team: team._id, fitnessGoal: 'endurance' });
  await Team.updateOne({ _id: team._id }, { $addToSet: { members: user._id } });
  return { user, team };
}

describe('OctoFit API contract', () => {
  it('creates and lists valid activities while rejecting invalid input', async () => {
    const { user, team } = await createUserAndTeam('Mona', 'mona@example.com', 'Mona');
    const invalid = await request(app).post('/api/activities').send({});
    expect(invalid.status).toBe(400);
    const missingReferences = await request(app).post('/api/activities').send({ userId: new mongoose.Types.ObjectId().toString(), teamId: new mongoose.Types.ObjectId().toString(), type: 'run', minutes: 30 });
    expect(missingReferences.status).toBeGreaterThanOrEqual(400);
    expect(missingReferences.status).toBeLessThan(500);
    for (const malformed of [{ userId: 'not-an-id', teamId: team._id.toString() }, { userId: user._id.toString(), teamId: 'not-an-id' }]) {
      const response = await request(app).post('/api/activities').send({ ...malformed, type: 'run', minutes: 30 });
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    }
    expect(await Activity.countDocuments()).toBe(0);
    const created = await request(app).post('/api/activities').send({ userId: user._id.toString(), teamId: team._id.toString(), type: 'run', minutes: 30 });
    expect(created.status).toBe(201);
    const listed = await request(app).get('/api/activities');
    expect(listed.body.activities).toHaveLength(1);
    for (const activity of [created.body.activity, listed.body.activities[0]]) {
      expect(activity).toMatchObject({ user: user._id.toString(), team: team._id.toString(), type: 'run', minutes: 30 });
      expect(activity.points).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(activity.occurredAt))).toBe(false);
    }
  });
  it('creates teams and exposes members', async () => {
    const member = await User.create({ name: 'Mona', email: 'mona@example.com', fitnessGoal: 'endurance' });
    const previousTeam = await Team.create({ name: 'Previous team', mascot: 'Mona', members: [member._id] });
    await User.updateOne({ _id: member._id }, { $set: { team: previousTeam._id } });
    const invalid = await request(app).post('/api/teams').send({ mascot: 'Mona' });
    expect(invalid.status).toBe(400);
    const created = await request(app).post('/api/teams').send({ name: 'Octocats', mascot: 'Mona', members: [member._id.toString()] });
    expect(created.status).toBe(201);
    expect(created.body.team).toMatchObject({ name: 'Octocats', mascot: 'Mona' });
    const transferredMember = await User.findById(member._id);
    const retainedPreviousTeam = await Team.findById(previousTeam._id);
    expect(transferredMember?.team?.toString()).toBe(created.body.team._id);
    expect(retainedPreviousTeam?.members.map((id) => id.toString())).not.toContain(member._id.toString());
    const duplicate = await request(app).post('/api/teams').send({
      name: 'Robocats',
      mascot: 'Mona',
      members: [member._id.toString(), member._id.toString().toUpperCase()],
    });
    expect(duplicate.status).toBe(400);
    const missing = await request(app).post('/api/teams').send({
      name: 'Missing member',
      mascot: 'Mona',
      members: [new mongoose.Types.ObjectId().toString()],
    });
    expect(missing.status).toBe(404);
    expect(await Team.countDocuments()).toBe(2);
    const listed = await request(app).get('/api/teams');
    expect(listed.body.teams).toHaveLength(2);
    const createdTeam = listed.body.teams.find((team: { name: string }) => team.name === 'Octocats');
    expect(createdTeam).toMatchObject({ name: 'Octocats', mascot: 'Mona' });
    expect(createdTeam.members.map((id: string) => id.toString())).toContain(member._id.toString());
  });
  it('retries overlapping transfers and keeps both membership representations consistent', async () => {
    const member = await User.create({ name: 'Mona', email: 'mona@example.com', fitnessGoal: 'endurance' });
    let releaseFirst!: () => void;
    let firstReached!: () => void;
    const firstPaused = new Promise<void>((resolve) => { firstReached = resolve; });
    const resumeFirst = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const originalUpdate = User.collection.updateMany.bind(User.collection);
    let updates = 0;
    const spy = vi.spyOn(User.collection, 'updateMany').mockImplementation(async (...args) => {
      updates += 1;
      if (updates === 1) {
        firstReached();
        await resumeFirst;
      }
      return originalUpdate(...args);
    });

    try {
      const first = request(app).post('/api/teams')
        .send({ name: 'First', mascot: 'Mona', members: [member._id.toString()] }).then((response) => response);
      await firstPaused;
      const second = await request(app).post('/api/teams')
        .send({ name: 'Second', mascot: 'Mona', members: [member._id.toString()] });
      releaseFirst();
      const firstResponse = await first;

      expect(second.status).toBe(201);
      expect(firstResponse.status).toBe(201);
      expect(updates).toBeGreaterThanOrEqual(3);
      const updatedUser = await User.findById(member._id).lean();
      const containingTeams = await Team.find({ members: member._id }).lean();
      expect(containingTeams).toHaveLength(1);
      expect(containingTeams[0]._id.toString()).toBe(updatedUser?.team?.toString());
      expect(await Team.countDocuments()).toBe(2);
    } finally {
      releaseFirst();
      spy.mockRestore();
    }
  });
  it('rolls back team creation and membership removal if the user update fails', async () => {
    const { user, team } = await createUserAndTeam('Mona', 'mona@example.com', 'Mona');
    const spy = vi.spyOn(User.collection, 'updateMany').mockRejectedValueOnce(new Error('Update failed'));
    try {
      const response = await request(app).post('/api/teams')
        .send({ name: 'New team', mascot: 'Mona', members: [user._id.toString()] });
      expect(response.status).toBe(500);
      expect(await Team.countDocuments()).toBe(1);
      expect((await Team.findById(team._id))?.members.map(String)).toContain(user._id.toString());
      expect((await User.findById(user._id))?.team?.toString()).toBe(team._id.toString());
    } finally {
      spy.mockRestore();
    }
  });
  it('orders leaderboard entries by total points', async () => {
    const mona = await createUserAndTeam('Mona', 'mona@example.com', 'Mona', 'Octocats');
    const hubot = await createUserAndTeam('Hubot', 'hubot@example.com', 'Hubot', 'Robocats');
    await Team.create({ name: 'Inactive team', mascot: 'Mona', members: [] });
    await Activity.create([
      { user: mona.user._id, team: mona.team._id, type: 'run', minutes: 25, points: 25, occurredAt: new Date() },
      { user: hubot.user._id, team: hubot.team._id, type: 'cycle', minutes: 20, points: 20, occurredAt: new Date() },
      { user: hubot.user._id, team: hubot.team._id, type: 'strength', minutes: 15, points: 15, occurredAt: new Date() },
    ]);
    const aggregation = vi.spyOn(Activity, 'aggregate');
    try {
      const response = await request(app).get('/api/leaderboard');
      expect(response.status).toBe(200);
      expect(response.body.leaderboard.map(({ teamName, totalPoints, rank }: { teamName: string; totalPoints: number; rank: number }) => ({ teamName, totalPoints, rank }))).toEqual([
        { teamName: 'Robocats', totalPoints: 35, rank: 1 },
        { teamName: 'Octocats', totalPoints: 25, rank: 2 },
        { teamName: 'Inactive team', totalPoints: 0, rank: 3 },
      ]);
      expect(aggregation).toHaveBeenCalledWith([
        { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
      ]);
    } finally {
      aggregation.mockRestore();
    }
  });
  it('ranks teams with no activities by name with zero points', async () => {
    await Team.create([
      { name: 'Zebras', mascot: 'Zebra', members: [] },
      { name: 'Alpacas', mascot: 'Alpaca', members: [] },
    ]);

    const response = await request(app).get('/api/leaderboard');
    expect(response.status).toBe(200);
    expect(response.body.leaderboard).toEqual([
      { teamName: 'Alpacas', totalPoints: 0, rank: 1 },
      { teamName: 'Zebras', totalPoints: 0, rank: 2 },
    ]);
  });
  it('suggests workouts that match each user activity pattern', async () => {
    const mona = await createUserAndTeam('Mona', 'mona@example.com', 'Mona', 'Octocats');
    const hubot = await createUserAndTeam('Hubot', 'hubot@example.com', 'Hubot', 'Robocats');
    const ari = await createUserAndTeam('Ari', 'ari@example.com', 'Ari', 'Mobility team');
    await User.updateOne({ _id: hubot.user._id }, { $set: { fitnessGoal: 'strength' } });
    await User.updateOne({ _id: ari.user._id }, { $set: { fitnessGoal: 'mobility' } });
    await Activity.create([
      { user: mona.user._id, team: mona.team._id, type: 'run', minutes: 40, points: 40, occurredAt: new Date() },
      { user: hubot.user._id, team: hubot.team._id, type: 'strength', minutes: 20, points: 20, occurredAt: new Date() },
      { user: ari.user._id, team: ari.team._id, type: 'walk', minutes: 15, points: 15, occurredAt: new Date() },
    ]);
    await Workout.create([
      { title: 'Intervals', focus: 'endurance', minutes: 30, difficulty: 'moderate' },
      { title: 'Strength Circuit', focus: 'strength', minutes: 30, difficulty: 'moderate' },
      { title: 'Mobility Flow', focus: 'mobility', minutes: 20, difficulty: 'easy' },
    ]);

    const monaResponse = await request(app).get('/api/workouts/suggestions/mona%40example.com');
    expect(monaResponse.status).toBe(200);
    expect(monaResponse.body.suggestions[0]).toMatchObject({ title: 'Intervals', focus: 'endurance', reason: 'Matches your run activity' });

    const hubotResponse = await request(app).get('/api/workouts/suggestions/hubot%40example.com');
    expect(hubotResponse.status).toBe(200);
    expect(hubotResponse.body.suggestions[0]).toMatchObject({ title: 'Strength Circuit', focus: 'strength', reason: 'Matches your strength activity' });

    const ariResponse = await request(app).get('/api/workouts/suggestions/ari%40example.com');
    expect(ariResponse.status).toBe(200);
    expect(ariResponse.body.suggestions[0]).toMatchObject({
      title: 'Mobility Flow',
      focus: 'mobility',
      reason: 'Matches your mobility fitness goal',
    });

    const unknownResponse = await request(app).get('/api/workouts/suggestions/nobody%40example.com');
    expect(unknownResponse.status).toBeGreaterThanOrEqual(400);
    expect(unknownResponse.status).toBeLessThan(500);
  });
});
