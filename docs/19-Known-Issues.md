# Known issues and blockers

> See [[20-Approval-Gates]] for approved scope and current status.

Future implementation decisions: exact round schedule, client assets, judging rubric, tie and repeat winner policies, certificate eligibility, provider/budget/access approvals. AI accuracy unmeasured, previous images not yet supplied. OTP and WhatsApp setup may require lead time. Deadline tight; manual fallback required. Record new issues with severity, reproduction, owner, status and resolution evidence.

## Phase 02 review limitations
- Registration tools are local previews. Terms acceptance currently previews the competition rules until approved terms are supplied. Submission remains disabled.
- Confirmed campaign copy and the public schedule and prize placeholders are visible. The prior event gallery and potential sponsor are hidden while assets and approval are pending. See the [[02-Client-Requirements]] checklist.
- A licensed Proxima Nova font file was not supplied. The campaign bundles the verified Mulish fallback and Montserrat locally.
- ESLint 9 remains in use because the current Next ESLint configuration includes import and JSX accessibility plugins whose published peer ranges end at ESLint 9.

## Redesign review notes

- The single closing registration form retains local fields and photos within the page. The preview clears on reload and keeps first-time and returning drafts separate. The terms control previews the campaign rules while final terms are pending.
- The courtyard art is decorative. The two matched submission examples still need approved photographs of the same Kolam showing the participant's name and the participant beside it. The sponsor and previous competition gallery are still hidden pending confirmation.

## Phase 03 dependencies

The user reports successful migrator authentication and migration status checks in pgAdmin. The applied schema matches the catalog. For Phase 04 the user granted runtime SELECT and INSERT on participants and those grants were verified. Ledger rows remain owner-only. See [[phases/Phase-03-Database-Storage]].

Local registration uses self-attestation. Phone ownership, returning identity, final terms, photo evidence and weekly submission processing are still pending. The local per-process rate limit is suitable for this test and is not a production abuse control.

The isolated Sydney registration and photo cloud tests passed and the temporary test access was removed. The photo test verified two weekly submissions, four encrypted image objects, recovery from a partial upload and scoped teardown. S3 accepted the exact DELETE calls. A post-delete HEAD returned HTTP 403 with the EC2 role's limited permissions. The bucket owner can independently verify absence using the run prefix and separate probe key in [[15-Deployment-Plan]]. Public backend exposure and website form integration remain pending. One-day RDS backup retention limits recovery, and Mumbai access and cutover remain pending.

## Resolved pre-commit findings

- **Ignore coverage.** Added targeted exclusions for common AWS and SSH credential paths, local secrets, exports and private artifacts. Git probes verified the exclusions and preserved both environment templates and the Prisma schema and migration SQL. Keep arbitrary secret files outside the checkout.
- **Local database guard.** Server startup uses the canonicalized connection string from `backend/src/local-registration-db.ts` in local registration mode. Tests using the installed driver confirm that URL query overrides are rejected and inherited connection defaults cannot redirect the localhost configuration. The public route remains disabled.
- **Private operator deadline (P2).** The private entry point now fails startup without a future approved UTC deadline and rejects authenticated requests at that deadline or later. It checks again after parsing to prevent a late body from reaching the database. The cloud test remains pending.
