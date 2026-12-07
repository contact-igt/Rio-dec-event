import assert from "node:assert/strict";
import { test } from "node:test";
import { formatJudgingScore, judgingTenths } from "../lib/judging-scale.ts";

test("displays historical totals and averages on the ten-point scale", () => {
  assert.equal(formatJudgingScore(6.3), "6.3/10");
  assert.equal(formatJudgingScore(0.025), "0.025/10");
  assert.equal(formatJudgingScore(6.33333333333), "6.33333/10");
  assert.equal(formatJudgingScore(0), "0/10");
  assert.equal(formatJudgingScore(10), "10/10");
});

test("all allowed criterion marks round-trip to unchanged integer points", () => {
  for (let tenths = 0; tenths <= 100; tenths++) {
    assert.equal(judgingTenths(String(tenths / 10)), tenths);
  }
  assert.equal(judgingTenths(""), null);
  assert.equal(judgingTenths("0"), 0);
  for (const invalid of [" ", "-0.1", "2.51", "10.1", "0x1", "NaN", "Infinity"]) {
    assert.equal(judgingTenths(invalid), undefined);
  }
});
