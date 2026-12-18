import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { rankFinalized, compareFinalized, eventPolicy, checkedSelection, prizeSlots } from "../src/event-results.ts";
import { winnerCertificate } from "../src/winner-certificate.ts";
import { scheduledRound } from "../src/round-schedule.ts";

test("ranks 4,500 participants by exact totals and ordered criteria, retaining unresolved ties", () => {
  const entries = [];
  for (let index = 0; index < 4500; index++) {
    const participantId = String(index);
    entries.push({ participantId, entryId: participantId + "-1", sum: 5000 + index, criteria: [0, 0, 0, 0, 0] });
    entries.push({ participantId, entryId: participantId + "-2", sum: 4500 + index, criteria: [1, 0, 0, 0, 0] });
  }
  entries.push({ participantId: "0", entryId: "0-3", sum: 9499, criteria: [0, 1, 0, 0, 0] });
  entries.push({ participantId: "1", entryId: "1-3", sum: 9499, criteria: [0, 1, 0, 0, 0] });
  entries.push({ participantId: "1", entryId: "1-4", sum: 9499, criteria: [0, 1, 0, 0, 0] });
  const results = rankFinalized(entries, 2);
  assert.equal(results.length, 4500);
  assert.deepEqual(results.slice(0, 3).map(({ participantId, rank, entryIds }) => [participantId, rank, entryIds]), [
    ["0", 1, ["0-3"]], ["1", 1, ["1-3", "1-4"]], ["4499", 3, ["4499-1"]],
  ]);
  const zeroes = [0, 0, 0, 0, 0];
  for (let index = 0; index < 5; index++) {
    const criteria = zeroes.map((_, current) => current === index ? 1 : 0);
    assert.ok(compareFinalized({ sum: 1, criteria }, { sum: 1, criteria: zeroes }) < 0);
  }
  assert.deepEqual(eventPolicy({}), { count: 3, certificates: "disabled", repeatWinners: "allow", publish: false });
  assert.throws(() => eventPolicy({ RIO_EVENT_CERTIFICATES: "submitted" }));
});

test("winner certificate preserves a stable ID and accepts English and Tamil names", async () => {
  const winner = await winnerCertificate("மீனா R.", "RIO001", 2, 3);
  assert.equal(winner.certificateId, "RIO-2026-W2-P3-RIO001");
  assert.equal(Buffer.from(winner.bytes).subarray(0, 5).toString(), "%PDF-");
  const pdf = await PDFDocument.load(winner.bytes);
  const programs = pdf.context.enumerateIndirectObjects()
    .flatMap(([, object]) => object instanceof PDFDict && object.has(PDFName.of("FontFile2"))
      ? [object.lookup(PDFName.of("FontFile2"), PDFRawStream)] : []);
  assert.ok(programs.length >= 2, "The Latin and Tamil font programs are embedded.");
  for (const stream of programs) {
    const signature = Buffer.from(decodePDFRawStream(stream).decode()).subarray(0, 4).toString("hex");
    assert.ok(["00010000", "74727565"].includes(signature), `Expected a TrueType SFNT program, got ${signature}`);
  }
  assert.equal((await winnerCertificate("Meena R.", "RIO001", 2, 3)).certificateId, winner.certificateId);
  assert.equal((await winnerCertificate("Demo Participant", "RIO001", 2, 3, true)).certificateId, "RIO-DEMO-2026-W2-P3-RIO001");
});

test("isolated demo exposes equal totals for manual review across participants and entries", () => {
  const entries = [
    { participantId: "RIO001", entryId: "A", sum: 8100, criteria: [4, 3, 2, 1, 2] },
    { participantId: "RIO001", entryId: "B", sum: 8100, criteria: [3, 4, 2, 1, 2] },
    { participantId: "RIO002", entryId: "C", sum: 8100, criteria: [1, 2, 3, 4, 2] },
  ];
  assert.deepEqual(rankFinalized(entries, 1, true).map(({ rank, entryIds }) => [rank, entryIds]), [[1, ["A", "B"]], [1, ["C"]]]);
  const ranked = rankFinalized(entries, 1, true);
  assert.throws(() => checkedSelection(["C", "B"], ranked, 2, ""), { code: "TIE_REQUIRES_REVIEW" });
  assert.deepEqual(checkedSelection(["C", "B"], ranked, 2, "Admin reviewed the tie.").map(({ submissionId }) => submissionId), ["C", "B"]);
  assert.throws(() => checkedSelection(["A", "B"], ranked, 2, "Reviewed"), { code: "DUPLICATE_PARTICIPANT" });
  assert.throws(() => checkedSelection(["C", "B", "A"], ranked, 3, "Reviewed"), { code: "INVALID_SELECTION" });
});

test("IST schedule opens at its exact start, closes at its exact end and honors manual closure", () => {
  const opensAt = new Date("2026-12-09T14:04:00+05:30");
  const closesAt = new Date("2026-12-10T14:04:00+05:30");
  const round = { status: "PLANNED", opensAt, closesAt };
  assert.equal(scheduledRound(round, opensAt.getTime() - 1).status, "PLANNED");
  assert.equal(scheduledRound(round, opensAt.getTime()).status, "OPEN");
  assert.equal(scheduledRound(round, closesAt.getTime()).status, "CLOSED");
  assert.equal(scheduledRound({ ...round, status: "CLOSED" }, opensAt.getTime()).status, "CLOSED");
});

test("demo prizes stop at the actual eligible count", () => {
  assert.equal(prizeSlots(3, 2, true), 2);
  assert.equal(prizeSlots(3, 0, true), 0);
  assert.equal(prizeSlots(3, 5, true), 3);
  assert.equal(prizeSlots(3, 2, false), 3);
  assert.equal(prizeSlots(null, 2, true), null);
});
