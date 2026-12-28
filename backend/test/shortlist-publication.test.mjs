import assert from "node:assert/strict";
import { test } from "node:test";
import { shortlistDesk } from "../test-support/shortlist-desk.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;

test("revised shortlist goes from scoring to Participant Updates and explains every blocked publication", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory", timeout: 60_000,
}, async (t) => {
  const { owner, week, people, policy, call, shortlist, publicWeek, statusOf, score, select, publish } = await shortlistDesk(t, pgBin, { limit: 10, count: 4 });
  async function saveLimit(limit) {
    const settings = await call("admin", `/competitions/${week.competitionId}`);
    await call("admin", `/competitions/${week.competitionId}`, { ...settings, weeks: settings.weeks.map((item) => ({ ...item, limit })) });
  }

  await t.test("the Week 1 limit is whatever Competition Settings saved, in every API", async () => {
    for (const limit of [10, 8, 3]) {
      await saveLimit(limit);
      assert.equal((await shortlist()).limit, limit);
      assert.equal((await call("admin", "/workflow")).weeks[0].limit, limit);
      assert.equal((await publicWeek()).limit, limit);
    }
  });

  await t.test("one unscored entry keeps Publish blocked and says so", async () => {
    await score(people[0], 80);
    await score(people[1], 70);
    await score(people[2], 60);
    const ready = await shortlist();
    const state = await select(ready.recommended, true);
    assert.deepEqual([state.completed, state.pending, state.selected.length], [3, 1, 3]);
    assert.equal(state.canPublish, false);
    assert.deepEqual(state.publishBlockers, ["UNSCORED_CONFIRMATION_REQUIRED"]);
    await publish(422, "UNSCORED_CONFIRMATION_REQUIRED");
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: [people[3].reference] }, 422);
    assert.equal((await publicWeek()).publishedAt, null);
    assert.equal(await statusOf(people[0]), "PENDING");
  });

  await t.test("a late score clears the saved selection, so the places must be filled again", async () => {
    await score(people[3], 90);
    const state = await shortlist();
    assert.deepEqual([state.selected, state.publishBlockers], [[], ["PLACES_UNFILLED"]]);
    await publish(409, "SHORTLIST_SELECTION_REQUIRED");
  });

  await t.test("lowering the limit below the saved selection is reported", async () => {
    await select((await shortlist()).recommended);
    await saveLimit(2);
    const state = await shortlist();
    assert.deepEqual([state.selectionIssue, state.publishBlockers], ["SHORTLIST_LIMIT_CHANGED", ["SELECTION_CHANGED"]]);
    await publish(409, "SHORTLIST_LIMIT_CHANGED");
    await saveLimit(3);
  });

  await t.test("unfilled places are reported", async () => {
    const state = await select([people[3].reference, people[0].reference]);
    assert.deepEqual(state.publishBlockers, ["PLACES_UNFILLED"]);
    await publish(409, "SHORTLIST_INCOMPLETE");
  });

  const { recommended } = await shortlist();
  assert.deepEqual(recommended, [people[3], people[0], people[1]].map(({ reference }) => reference));
  assert.deepEqual((await select(recommended, true)).publishBlockers, []);

  await t.test("the publication setting being off is reported", async () => {
    policy.publish = false;
    const state = await shortlist();
    assert.deepEqual([state.canPublish, state.publishBlockers], [false, ["PUBLICATION_DISABLED"]]);
    await publish(403);
    policy.publish = true;
  });

  await t.test("a future publication date is reported with its time", async () => {
    const later = new Date(Date.now() + 86_400_000);
    await owner.query("UPDATE competition_workflow_rounds SET publish_after=$1 WHERE round_id=$2", [later, week.roundId]);
    const state = await shortlist();
    assert.deepEqual([state.publishBlockers, state.publishFrom], [["DATE_NOT_REACHED"], later.toISOString()]);
    await publish(409, "SHORTLIST_NOT_READY");
    await owner.query("UPDATE competition_workflow_rounds SET publish_after=$1 WHERE round_id=$2", [new Date(Date.now() - 86_400_000), week.roundId]);
  });

  await t.test("publishing reaches the public page data and Participant Updates", async () => {
    const before = await shortlist();
    assert.deepEqual([before.canPublish, before.publishBlockers], [true, []]);
    await publish(200);
    const after = await shortlist();
    assert.deepEqual([after.state, after.published, after.publishBlockers], ["PUBLISHED", recommended, []]);
    const shown = await publicWeek();
    assert.ok(shown.publishedAt);
    assert.deepEqual(shown.entries.map(({ submissionId }) => submissionId), recommended);
    assert.deepEqual(Object.keys(shown.entries[0]).sort(), ["participantId", "submissionId"]);
    assert.deepEqual(await Promise.all(people.map(statusOf)), ["SHORTLISTED", "SHORTLISTED", "NOT_SHORTLISTED", "SHORTLISTED"]);
  });
});
