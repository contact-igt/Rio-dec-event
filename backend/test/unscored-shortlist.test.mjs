import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { shortlistDesk } from "../test-support/shortlist-desk.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
const options = { skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory", timeout: 90_000 };
const needsTick = ["UNSCORED_CONFIRMATION_REQUIRED"];

function captureLogs(t) {
  const lines = [];
  t.mock.method(console, "log", (line) => lines.push(String(line)));
  return () => lines.filter((line) => line.startsWith("RIO shortlist published"));
}
const scores = async (owner) => (await owner.query(`SELECT count(*)::int AS rows,count(DISTINCT submission_id)::int AS entries FROM weekly_score_revisions`)).rows[0];

for (const limit of [8, 10]) test(`290 entries with 10 scored publish within a limit of ${limit}`, options, async (t) => {
  const published = captureLogs(t);
  const desk = await shortlistDesk(t, pgBin, { limit, count: 290 });
  const { owner, week, people, call, shortlist, select, publish, score } = desk;
  const scored = people.slice(0, 10);

  await t.test("nothing can be published before any entry is scored", async () => {
    const state = await shortlist();
    assert.deepEqual([state.pending, state.publishBlockers], [290, [...needsTick, "SELECTION_REQUIRED"]]);
    await publish(409, "SHORTLIST_SELECTION_REQUIRED", { unscoredReviewed: 290, confirmShortfall: true });
  });

  for (const [index, person] of scored.entries()) await score(person, 90 - index);
  let state = await select((await shortlist()).recommended, true);
  const chosen = scored.slice(0, limit).map(({ reference }) => reference);

  await t.test("the tick is required and every other rule still applies", async () => {
    assert.deepEqual([state.completed, state.pending, state.selected, state.canPublish, state.canConfirmUnscored, state.publishBlockers],
      [10, 280, chosen, false, true, needsTick]);
    await publish(422, "UNSCORED_CONFIRMATION_REQUIRED");
    for (const wrong of [0, 279, 281, "280", null, true]) await publish(409, "UNSCORED_COUNT_CHANGED", { unscoredReviewed: wrong });
    await call("admin", "/workflow/shortlist/1/approve", { version: state.version, unscoredReviewed: 280 }, 409);
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: [people[20].reference] }, 422);
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: people.slice(0, limit + 1).map(({ reference }) => reference) }, 422);
    await call("judge", "/workflow/shortlist/1/publish", { version: state.version, unscoredReviewed: 280 }, 403);
    desk.policy.publish = false;
    await publish(403, undefined, { unscoredReviewed: 280 });
    desk.policy.publish = true;
    const setDate = (at) => owner.query("UPDATE competition_workflow_rounds SET publish_after=$1 WHERE round_id=$2", [at, week.roundId]);
    await setDate(new Date(Date.now() + 86_400_000));
    assert.equal((await shortlist()).canConfirmUnscored, false);
    await publish(409, "SHORTLIST_NOT_READY", { unscoredReviewed: 280 });
    await setDate(new Date(Date.now() - 86_400_000));
    await select(chosen.slice(1));
    await publish(409, "SHORTLIST_INCOMPLETE", { unscoredReviewed: 280, confirmShortfall: true });
    await select(chosen, true);
  });

  await t.test("a draft score counts as unscored and cannot be shortlisted", async () => {
    await score(people[10], 95, { finalize: false });
    state = await shortlist();
    // Saving any score clears the selection, as before.
    assert.deepEqual([state.pending, state.selected], [280, []]);
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: [people[10].reference] }, 422);
    await select(state.recommended, true);
  });

  await t.test("a count that changed after the tick is refused", async () => {
    const extra = randomUUID();
    await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
      VALUES($1,$2,$3,$4,$5,2,'SUBMITTED',now()-interval '2 days',now())`, [extra, week.competitionId, `RIO-${randomUUID()}`, people[0].participantId, week.roundId]);
    await publish(409, "UNSCORED_COUNT_CHANGED", { unscoredReviewed: 280 });
    assert.equal((await shortlist()).pending, 281);
    assert.equal((await desk.publicWeek()).publishedAt, null);
    assert.deepEqual(published(), []);
  });

  const before = await scores(owner);
  await t.test("publishing reaches the landing page data and Participant Updates", async () => {
    await publish(200, undefined, { unscoredReviewed: 281 });
    state = await shortlist();
    assert.deepEqual([state.state, state.published, state.pending, state.canConfirmUnscored, state.publishBlockers], ["PUBLISHED", chosen, 281, false, []]);
    assert.deepEqual((await desk.publicWeek()).entries.map(({ submissionId }) => submissionId), chosen);
    assert.deepEqual((await desk.entriesOf(people[0])).map(({ status }) => status), ["SHORTLISTED", "NOT_SHORTLISTED"]);
    for (const person of [people[10], people[289], ...scored.slice(limit)]) assert.equal(await desk.statusOf(person), "NOT_SHORTLISTED");
    assert.deepEqual(await scores(owner), before, "publishing must not write any score");
    const { rows: [version] } = await owner.query(`SELECT recorded_by,recorded_at FROM scored_shortlist_versions WHERE state='PUBLISHED'`);
    assert.equal(version.recorded_by, "admin@example.invalid");
    assert.ok(version.recorded_at);
    assert.deepEqual(published(), [`RIO shortlist published: round=1 roundId=${week.roundId} version=${state.version} unscored=281`]);
    // Repeating the same request succeeds without publishing or logging again.
    await call("admin", "/workflow/shortlist/1/publish", { version: state.version - 1, unscoredReviewed: 281 });
    assert.equal(published().length, 1);
  });

  await t.test("admin labels show unscored entries without inventing a review", async () => {
    const gallery = async (person) => (await call("admin", `/submissions?q=${person.reference}`)).rows[0];
    assert.deepEqual([(await gallery(people[289])).reviewStatus, (await gallery(people[289])).score], ["Unscored", null]);
    assert.equal((await gallery(people[10])).reviewStatus, "Draft Score");
    assert.equal((await gallery(people[1])).reviewStatus, "Scored");
    const detail = await call("admin", `/workflow/entry/${people[289].reference}`);
    assert.deepEqual([detail.status, detail.scores], ["Unscored", []]);
    const [round] = (await call("admin", "/workflow")).weeks;
    assert.deepEqual([round.publicationState, round.completed, round.pending], ["PUBLISHED", 10, 281]);
  });

  await t.test("a missed entry can be scored and published after reopening", async () => {
    const missed = people[289];
    assert.equal((await call("judge", `/workflow/entry/${missed.reference}`)).canScore, false);
    assert.equal((await score(missed, 99, { expected: 409 })).code, "SHORTLIST_PUBLISHED");
    await call("admin", "/workflow/shortlist/1/reopen", { version: state.version });
    assert.equal((await call("judge", `/workflow/entry/${missed.reference}`)).status, "Pending Review");
    assert.equal((await call("judge", `/workflow/entry/${missed.reference}`)).canScore, true);
    await score(missed, 99, { finalize: false });
    await score(missed, 99, { version: 1 });
    // Both entries from one participant are now scored, but only one can be chosen.
    const second = { reference: people[0].reference.replace(/-01$/, "-02") };
    await score(second, 98);
    state = await shortlist();
    assert.deepEqual([state.pending, state.recommended[0]], [279, missed.reference]);
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: [people[0].reference, second.reference] }, 422);
    assert.equal(await desk.statusOf(missed), "NOT_SHORTLISTED", "the earlier publication stays visible until republished");
    await select(state.recommended, true);
    await publish(422, "UNSCORED_CONFIRMATION_REQUIRED");
    await publish(200, undefined, { unscoredReviewed: 279 });
    assert.equal(await desk.statusOf(missed), "SHORTLISTED");
    assert.equal(published().length, 2);
  });

  if (limit === 8) await t.test("the final round still needs every entry scored", async () => {
    const ago = (days) => new Date(Date.now() - days * 86_400_000);
    await owner.query(`UPDATE competitions SET starts_at=$2,final_opens_at=$3,final_review_opens_at=$3,final_closes_at=$4,final_shortlist_select_at=$4,final_shortlist_at=$4 WHERE id=$1`,
      [week.competitionId, ago(10), ago(0.9), ago(0.1)]);
    const final = randomUUID();
    await owner.query(`INSERT INTO competition_round_settings(competition_id,number,opens_at,closes_at,publish_after,shortlist_limit,exclusive_final)
      VALUES($1,2,$2,$3,$3,1,true)`, [week.competitionId, ago(0.9), ago(0.1)]);
    await owner.query(`INSERT INTO rounds(id,competition_id,number,opens_at,closes_at,status,exclusive_final,updated_at) VALUES($1,$2,2,$3,$4,'CLOSED',true,now())`,
      [final, week.competitionId, ago(0.9), ago(0.1)]);
    await owner.query("INSERT INTO competition_workflow_rounds(round_id,shortlist_limit,publish_after) VALUES($1,1,$2)", [final, ago(0.1)]);
    await owner.query("INSERT INTO judging_weeks(round_id) VALUES($1)", [final]);
    await owner.query("INSERT INTO judging_assignments(round_id,judge_id) VALUES($1,$2)", [final, desk.judge.id]);
    for (const { participantId } of [people[1], people[2]]) await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
      VALUES($1,$2,$3,$4,$5,1,'SUBMITTED',now()-interval '12 hours',now())`, [randomUUID(), week.competitionId, `RIO-${randomUUID()}`, participantId, final]);
    const entry = { reference: people[1].reference.replace("-W1-", "-W2-") };
    await score(entry, 90);
    const saved = await select([entry.reference], true, "final");
    assert.deepEqual([saved.pending, saved.canPublish, saved.canConfirmUnscored, saved.publishBlockers], [1, false, false, ["ENTRIES_PENDING"]]);
    await publish(409, "SHORTLIST_NOT_READY", { unscoredReviewed: 1 }, "final");
    await publish(409, "SHORTLIST_NOT_READY", {}, "final");
  });
});
