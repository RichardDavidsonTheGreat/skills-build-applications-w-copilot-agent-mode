# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Team creation uses MongoDB transactions and requires a replica set. Codespaces starts a single-node `rs0` replica set; an existing standalone MongoDB instance must be stopped and restarted with `--replSet rs0` before it can be initialized. Outside Codespaces, configure a replica set and use `MONGODB_URI` if necessary.
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

Record your plan here before editing code.

- Presentation tier decision: Replace the placeholder card behavior. Add loading, populated, empty, and accessible error states. Use the existing API client consistently.
- Logic tier decision: Add activity/team validation and creation. Add leaderboard aggregation. Add email-based workout matching and ranking.
- Data tier decision: Add Mongoose validation and required fields. Complete the seed implementation.
- Activity tracking approach: POST /api/activities validates user and team to make sure they exist and validates type, minutes, points and occurredAt to make sure the data makes sense.
- Team management approach: Require a team name and mascot. Default members to an empty array. Preserve submitted names, mascots, and member IDs, and transfer members atomically in a transaction.
- Leaderboard approach: Aggregate activity points by team. Sort teams descending by totalPoints.
- Workout suggestions approach: Find the user by email. Match each suggestion's focus to the user's fitness goal.

## Test plan

Record the commands you run and what each failure means.

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend` Confirms required fields, relationships, and idempotent seed behavior.
- API command: `npm run test:api --prefix octofit-tracker/backend` Confirms activity/team endpoints, validation responses, leaderboard ordering, and personalized suggestions.
- Frontend command: `npm test --prefix octofit-tracker/frontend` Confirms data rendering plus loading, empty, and accessible error states.
- Backend build command: `npm run build --prefix octofit-tracker/backend` Confirms backend compilation.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend` Confirms frontend compilation and Vite production bundling.
