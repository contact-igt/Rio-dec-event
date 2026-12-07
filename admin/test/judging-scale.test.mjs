import assert from "node:assert/strict";
import { test } from "node:test";
import { displayJudgingPoints, formatJudgingScore, storedJudgingMark } from "../lib/judging-scale.ts";

test("displays historical totals and averages on the ten-point scale", () => {
  assert.equal(formatJudgingScore(63), "6.3/10");
  assert.equal(formatJudgingScore(63.33), "6.333/10");
  assert.equal(formatJudgingScore(0), "0/10");
  assert.equal(formatJudgingScore(100), "10/10");
});

test("all allowed criterion marks round-trip to unchanged integer points", () => {
  for (const maximum of [15, 20, 25]) {
    for (let points = 0; points <= maximum; points++) {
      assert.equal(storedJudgingMark(displayJudgingPoints(points), maximum), points);
    }
  }
  for (const invalid of ["", " ", "-0.1", "2.51", "2.6", "NaN", "Infinity"]) {
    assert.equal(storedJudgingMark(invalid, 25), undefined);
  }
});
