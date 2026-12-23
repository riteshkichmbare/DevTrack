# DevTrack

> Your development team's intelligence layer.
> Know what your team planned, what actually happened, and what needs attention — all in one workspace.

DevTrack connects project management (projects, tasks, Kanban) with real GitHub activity,
then flags mismatches (**Reality Check**), surfaces risks (**Risk Radar**) and answers
questions with an optional AI assistant.

## Tech stack

| Part | Stack |
|---|---|
| Client | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query |
| Server | Node.js, Express 5, TypeScript, MongoDB + Mongoose, Zod |
| Testing | Vitest, Supertest |

## Project structure

```text
devtrack/
├── client/                 React app (Vite)
│   └── src/
│       ├── components/     shared UI components
│       ├── features/       feature code: auth, projects, tasks, github, risks, ...
│       ├── layouts/        PublicLayout, AppLayout
│       ├── pages/          route pages
│       ├── services/api.ts fetch wrapper for /api/v1
│       └── router.tsx      routes
├── server/                 Express API (MVC)
│   ├── src/
│   │   ├── models/         M – Mongoose schemas (User, Organization, Task, ...)
│   │   ├── controllers/    C – handle request/response, call services
│   │   ├── routes/         URL → middleware → controller (index.ts mounts all)
│   │   ├── services/       business logic (Reality Check, risk rules, GitHub sync)
│   │   ├── validators/     Zod schemas for request input
│   │   ├── middleware/     auth, role checks, validation, errors
│   │   ├── config/         env validation, database
│   │   ├── jobs/           scheduled sync, risk detection
│   │   ├── sockets/        Socket.IO (later)
│   │   ├── utils/          ApiError, response helpers, logger
│   │   ├── app.ts          Express app (exported for tests)
│   │   └── server.ts       entry point
│   └── tests/
└── docs/
```

## Getting started

Requirements: Node.js 20+ and a MongoDB database (local, or a free MongoDB Atlas cluster).

```bash
npm install
cp server/.env.example server/.env    # then fill in MONGODB_URI and JWT_SECRET
npm run dev                           # starts server (:5000) and client (:5173)
```

On Windows PowerShell use `Copy-Item server/.env.example server/.env` instead of `cp`.

Open http://localhost:5173. The landing page shows whether the API and database are reachable.

## Scripts (run from the root)

| Command | What it does |
|---|---|
| `npm run dev` | Run server and client together |
| `npm test` | Run server tests |
| `npm run typecheck` | Type-check both apps |
| `npm run build` | Production build of both apps |

## Architecture (MVC)

The **View** is the React client. The server holds Models and Controllers:

```text
Request → routes/ → middleware/ (auth, validate) → controllers/ → services/ → models/ → MongoDB
```

- **Routes** only map URLs to controllers.
- **Controllers** stay thin: read input, call a service, send the response.
- **Services** hold business logic so it can be reused by controllers, jobs and webhooks.
- **Models** define data shape and indexes. Every organization-owned model has an `orgId`.

File naming: `task.model.ts`, `task.controller.ts`, `task.routes.ts`, `task.service.ts`, `task.validator.ts`.

## API conventions

- Base path: `/api/v1`
- Success: `{ "success": true, "data": ..., "meta"?: ... }`
- Error: `{ "success": false, "error": { "code", "message", "details"? } }`

## Roadmap

1. **Month 1:** auth, organizations, projects, tasks, Kanban
2. **Month 2:** GitHub App, webhooks, PR ↔ task linking
3. **Month 3:** Reality Check, Risk Radar, AI summaries
4. **Month 4:** notifications, analytics, testing, deployment
