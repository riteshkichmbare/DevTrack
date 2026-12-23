# DevTrack

> Your development team's intelligence layer.
> Know what your team planned, what actually happened, and what needs attention — all in one workspace.

DevTrack connects project management (projects, tasks, Kanban) with real GitHub activity,
then flags mismatches (**Reality Check**), surfaces risks (**Risk Radar**) and answers
questions with an optional AI assistant.

## Tech stack

| Part | Stack |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query |
| Backend | Node.js, Express 5, TypeScript, MongoDB + Mongoose, Zod |
| Testing | Vitest, Supertest |

## Project structure (MVC)

```text
DevTrack/
├── frontend/               V – View (React)
│   └── src/
│       ├── components/     reusable UI pieces
│       ├── layouts/        page shells (header, sidebar)
│       ├── pages/          one file per page
│       ├── services/       API calls to the backend
│       ├── router.tsx      routes
│       └── main.tsx        entry point
│
├── backend/                M + C – API (Express)
│   ├── src/
│   │   ├── models/         M – Mongoose schemas
│   │   ├── controllers/    C – request handling and logic
│   │   ├── routes/         URL → controller (index.ts mounts all under /api/v1)
│   │   ├── middleware/     auth, validation, error handling
│   │   ├── config/         environment variables, database
│   │   ├── utils/          helpers
│   │   ├── app.ts          Express app
│   │   └── server.ts       entry point
│   └── tests/
│
├── docs/
└── package.json            runs frontend and backend together
```

### How a request flows

```text
Frontend (View) → routes/ → middleware/ → controllers/ → models/ → MongoDB
                                               ↓
                                      JSON response → Frontend
```

File naming: `task.model.ts`, `task.controller.ts`, `task.routes.ts`.

## Getting started

Requirements: Node.js 20+ and a MongoDB database (local, or a free MongoDB Atlas cluster).

```powershell
npm install
Copy-Item backend/.env.example backend/.env   # then fill in MONGODB_URI and JWT_SECRET
npm run dev                                   # backend :5000, frontend :5173
```

Open http://localhost:5173. The landing page shows whether the API and database are reachable.

## Scripts (run from the root)

| Command | What it does |
|---|---|
| `npm run dev` | Run backend and frontend together |
| `npm run dev:backend` | Run only the backend |
| `npm run dev:frontend` | Run only the frontend |
| `npm test` | Run backend tests |
| `npm run typecheck` | Type-check both apps |
| `npm run build` | Production build of both apps |

## API conventions

- Base path: `/api/v1`
- Success: `{ "success": true, "data": ..., "meta"?: ... }`
- Error: `{ "success": false, "error": { "code", "message", "details"? } }`

## Roadmap

1. **Month 1:** auth, organizations, projects, tasks, Kanban
2. **Month 2:** GitHub App, webhooks, PR ↔ task linking
3. **Month 3:** Reality Check, Risk Radar, AI summaries
4. **Month 4:** notifications, analytics, testing, deployment
