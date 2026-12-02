# Kolam Competition — Landing-first project vault

Open this folder as an Obsidian vault and as the Codex workspace. The existing project planning is retained for reference, not as authorization to build future features.

## Start here
- [[AGENTS]] — mandatory Codex instructions
- [[docs/20-Approval-Gates]] — current approved scope and locked tasks
- [[docs/phases/Phase-04-Registration-Backend]] — current local registration task
- [[FIRST-CODEX-PROMPT]] — copy into Codex
- [[docs/17-Project-Progress]] — automatically maintained by Codex after work
- [[docs/21-Development-Log]] — dated implementation history

The user reports company Vercel deployment and review of Phase 02. Follow [[docs/20-Approval-Gates]] for the scoped local backend foundation.

## Run the landing page locally

From the vault root, run:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open [the local site](http://127.0.0.1:3000/). Run `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` from `frontend`. The build exports static files to `frontend/out`. Application structure and current status are in [[docs/17-Project-Progress]].

## Run the local backend

From the workspace root with Node.js 24.11 or newer on the 24 line:

```powershell
cd backend
npm.cmd ci
npm.cmd run dev
```

Open [API health](http://127.0.0.1:4000/api/health). The server binds to loopback. For a compiled run, use `npm.cmd run build` followed by `npm.cmd start`. The initial local migration has been applied per the user. See [[docs/phases/Phase-03-Database-Storage]] for readiness, permissions and the current migration record. Further migrations require explicit approval.

To opt into synthetic-only participant registration, follow the two local startup commands and pgAdmin verification steps in [[docs/phases/Phase-04-Registration-Backend]]. Production builds keep registration disabled.

The user reports completed temporary AWS development infrastructure in Sydney. See [[docs/15-Deployment-Plan]] for the inventory, blockers and review-only deployment commands. AWS integration approval is separate from the local setup.
