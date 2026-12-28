# Release plan — Tasks 1, 2 and 4, and unscored shortlists

Status: contents approved by the user on 2026-12-28. The user added the `rio-registration` connection fix the same day. **Do not push until the user says "go".** Done so far: steps 2, 3 and 4 of Before release. Nothing has been pushed.

No database migration, grant or data change is included. Archiving (Task 3) is excluded: `12c22c7`, `39a8368` and `5cc1554` must not be pushed, so never push the local `development` or `feature/admin-panel` branches as they stand.

## What goes where

| Target | Deploys | Contents |
| --- | --- | --- |
| `development` (now `68a82fb`) | Backend on Railway: admin, registration, upload gateway | `c44a56a` Task 1, `5284353` Task 2, `0e4395e` test repair, `0fa38e9` Task 4 backend, `42a369b` first version of this plan, `c9dcc62` unscored shortlists, `21fd818` and the commit after it (connection fix, with this plan). All are on `release/shortlist-unscored-backend` |
| `feature/admin-panel` (now `15a56c5`) | Both live sites | `1d43169` (only the `admin/` files of `5284353`), `e690060` (Task 4 website), then `54a7fef` (`admin/` files of `c9dcc62`). All are on `release/shortlist-unscored-sites` |

Task 4 commits: `0fa38e9` (backend, on `fix/dropped-photo-uploads`) and `f5a3902` (website, on `fix/dropped-photo-uploads-web`). `e690060` is the same website change on the release branch.

The user approved the unscored-shortlist change for this release on 2026-12-28. A draft score counts as unscored: only a finalised score makes an entry scored, so entries with drafts are included in the number the admin confirms. The earlier branches `fix/dropped-photo-uploads` (`42a369b`) and `release/tasks-1-2-4-sites` (`e690060`) are unchanged, so Tasks 1, 2 and 4 can still be released without it.

The **release commit** for the backend is the tip of `release/shortlist-unscored-backend`, which holds the final connection fix and this plan. Show it with `git rev-parse --short release/shortlist-unscored-backend`.

The branches have diverged and a full merge conflicts in eight files, including `registration.tsx` and the upload gateway. This release therefore does not merge them. The `admin/` part of `5284353` was checked and applies cleanly to `15a56c5`. The Task 4 website work was built directly on `15a56c5`.

## Before release

1. Confirm both remote branches are still at the commits above. If not, stop and recheck.
2. **Done:** `RIO_EVENT_PARTICIPANT_UPDATES_ENABLED` was set on `rio-registration` on 28 December at 12:54 IST. The service now runs deployment `f2ddb93c` at `68a82fb`, live since 12:56 IST.
3. **Done:** the user set `RIO_EVENT_PUBLICATION_ENABLED=true` on the admin backend. The service now runs deployment `d38a3bad` at `68a82fb`, live since 13:22 IST on 28 December. The variable exists on the service; its value was not read.
4. **Done:** a photo upload succeeded after the 12:56 IST deployment (`POST /api/private-test/submissions`, 201 at 13:26 IST on 28 December), as reported by the user.

   The earlier check for no new connection timeouts is replaced by the connection check after the backend push, below. The live service cannot pass it without the fix in this release: 6 of 46 status checks returned 503 between 13:40 and 13:50 IST.
5. Confirm that `RIO_PHOTO_LIMIT_MB` is equal on the gateway and `rio-registration`; both have it, but the values were not read.
6. Record the current deployment of each site. Check that the Railway rollback targets below are still the live deployments.
7. Choose a quiet hour, away from midnight IST. A restart drops uploads in progress, and those can now last up to five minutes. Check the Railway draining time.

### Railway rollback targets

| Service | Roll back to | Commit |
| --- | --- | --- |
| `rio-registration` | `f2ddb93c` | `68a82fb` |
| Admin backend | `d38a3bad` | `68a82fb` |
| `website-adapter` (gateway) | `ce6492aa` | `68a82fb` |

A Railway rollback also restores the variables that deployment had:

- Do not use `2ecae587` for `rio-registration`. It would turn Participant Updates off again.
- Do not use `6a0d7f32` for the admin backend. It would turn publishing off again.

Gateway memory is confirmed: the limit is 24 GB. The gateway may hold up to 220 MB of incoming photos, plus working copies of the two uploads being processed.

## Order

1. Push `release/shortlist-unscored-backend` to `development`. It is a fast-forward from `68a82fb`.
2. In Railway, open the latest deployment of the admin service, `website-adapter` and `rio-registration`, and compare each commit with the release commit.
3. If `rio-registration` is still on `68a82fb`, open it, press Cmd+K and choose **Deploy Latest Commit**. Do not use Redeploy, which can run the old commit again. Do the same for any other of the three that was missed.
4. The backend stage passes only when all three services show the release commit, are healthy and pass the backend smoke tests. Until then, do not push the sites.
5. **Connection check.** Start when `rio-registration` is live on the release commit, and watch it for 15 minutes. It passes only if, in the logs of the gateway and `rio-registration`:
   - `/api/private-test/status` was requested and never returned 503;
   - no database connection timeout was logged.

   If it fails, **do not push the sites**. Record the times and counts and stop for a decision. Roll back only if the service is worse than before the push.
6. Push `release/shortlist-unscored-sites` to `feature/admin-panel`. It is a fast-forward from `15a56c5`. Then run the site smoke tests.

`rio-registration` did not deploy by itself on the last three pushes to `development` (`a6f15f2`, `8b80390`, `68a82fb`). Those pushes did not change its own code, but this release does. The cause is not confirmed. It is connected to the same repository, branch and folder as the other services, so check its automatic deployment setting in Railway.

Backend first is required for the full benefit: the new site against the old gateway is still cut off at 65 seconds. Each half is safe with the old version of the other. The unscored tick appears only when both halves are live; until then a round with unscored entries stays blocked.

## Smoke tests

Backend:

1. All three services answer their health checks. All three show the release commit. `PARTICIPANT_UPDATES_DISABLED` must not appear in the `rio-registration` startup log, and `PUBLICATION_DISABLED` must not appear in the admin startup log.
2. Participant Updates with a made-up Registration ID and mobile returns the normal "not found" answer, not 404.
3. `/api/event/winners?workflow=1` returns 200 and the current public site still loads.
4. Do not test publishing on the live round. After the first real publication, the admin log shows `RIO shortlist published:` with the round, version and unscored count.

Sites:

1. Rankings shows the saved limit and a reason whenever Publish is disabled. Do not select or publish. If a closed general round has unscored entries and publishing is on, the tick shows their number, including entries with only a draft score, and Publish stays disabled while it is empty.
2. On a phone limited to a slow connection, choose two photos. The person check finishes with a request of roughly 200 KB. Stop before submitting.
3. A complete upload needs a real entry, so it needs separate approval: one staff entry, or watch the next genuine uploads.
4. For the next day, count dropped (499) `POST /api/private-test/submissions` requests by duration and compare them with the table below. The clusters at about 30 and 60 seconds should go. Count 201 responses separately. Watch gateway memory and `PHOTO_UPLOAD_BUSY`.

### Before-release figures

Railway gateway log, 19 December to 28 December 12:55 IST. The path in this log leaves out `?check=person`, so person checks and real submissions cannot be separated among the 499s. Never divide the 499 count by the 201 count.

| Dropped (499) after | Requests | Likely cause |
| --- | --- | --- |
| Under 28 s | 117 | Not a time limit in the site; people leaving or losing connection |
| 28 to 35 s | 42 | The site's 30-second person-check limit |
| 35 to 55 s | 47 | Unknown |
| 55 to 65 s | 17 | The site's 60-second submission limit |
| 65 s or more | 6 | Unknown |

Saved entries (201), counted separately: 303.

## Rollback

1. Site fault: restore the previous site deployment, then revert the website commit on `feature/admin-panel`.
2. Backend fault: roll the affected service back to its deployment in the Railway rollback targets table, then revert the commit on `development`.
3. The halves can be rolled back separately and in either order. A shortlist already published with unscored entries stays valid after a backend rollback, but the old backend cannot score a missed entry after Reopen. There is no database step, and stored photos and entries are unaffected.
4. Roll back at once if uploads fail for participants on good connections, the gateway restarts or runs out of memory, or any participant has two entries for one day.

## The extra Railway service: Rio-dec-event

Checked read-only on 2026-12-28. Nothing was changed.

- **Would a push redeploy it?** It could, but probably will not. It is connected to `development` and `/backend`, like the others. It has not deployed since 21 December (`1a36f7f`), although later pushes deployed other services. Its automatic deployment setting could not be read.
- **Does anything still use it?** No use was found. From 21 to 28 December its public address received two requests, both for `/robots.txt` and both answered 404. No other service looked up its private address, and no branch in this repository mentions either address.
- **What does it run?** The original starter API (`npm start`). Its only variable is `HOST`, so it has no database, photo storage or registration access. If a push does redeploy it, participants are not affected.
- **For this release:** ignore it. It is not one of the three services that must show the release commit. Removing it is a separate decision.

## Checks on the release branches

Run on 2026-12-28.

- Backend (`c9dcc62`): typecheck and build passed; tests 132 of 132 with PostgreSQL 16.16 and the official database roles.
- Backend with the connection fix: typecheck and build passed; tests 135 of 135, none skipped, with the same database and roles.
- Sites (`54a7fef`): lint, typecheck and production build passed for `admin/` and `frontend/`, including the Vercel-style `frontend/` build. Tests: admin 8 of 8, frontend 39 of 39.
