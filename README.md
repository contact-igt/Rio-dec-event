# Kolam Competition — Landing-first project vault

Open this folder as an Obsidian vault and as the Codex workspace. The existing project planning is retained for reference, not as authorization to build future features.

## Start here
- [[AGENTS]] — mandatory Codex instructions
- [[docs/20-Approval-Gates]] — current approved scope and locked tasks
- [[docs/phases/Phase-02-Landing-Page]] — only current development phase
- [[FIRST-CODEX-PROMPT]] — copy into Codex
- [[docs/17-Project-Progress]] — automatically maintained by Codex after work
- [[docs/21-Development-Log]] — dated implementation history

Selected core tech stack is accepted by the user; external providers, infrastructure and future functionality remain pending. The local landing page is implemented and awaiting review. All future phases are locked until explicitly authorized.

## Run the landing page locally

From the vault root, run:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open [the local site](http://127.0.0.1:3000/). Run `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` from `frontend`. The build exports static files to `frontend/out`. Application structure and current status are in [[docs/17-Project-Progress]].
