import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drawFront } from "../src/art.js";
import { MOVES } from "../src/moves.js";

const expected = JSON.parse(readFileSync(new URL("./fixtures/front-frames.json", import.meta.url), "utf8"));
const common = {
  routineId: "full",
  stepIndex: 0,
  totalSteps: 9,
  stepStartedAt: 0,
  pausedAt: 0,
  nudgeStartedAt: 0,
  nextBreakAt: 600000,
  nextBreakText: "09:10",
  nextSnoozeText: "09:10",
  workStart: "09:00",
  stats: { breaks: 1, minutes: 1, streak: 1 },
};

function assertFrame(id, state, now) {
  const hash = createHash("sha256").update(drawFront(state, now)).digest("hex");
  assert.equal(hash, expected[id], id);
}

test("sampled front frames remain pixel-identical to the approved baseline", () => {
  for (const [stepIndex, move] of MOVES.entries()) {
    for (const elapsed of [0, 375, 1000, 1750]) {
      assertFrame(`${move.id}-${elapsed}`, { ...common, mode: "routine", moveId: move.id, stepIndex }, elapsed);
    }
  }

  const states = [
    ["idle", { mode: "idle", moveId: "neck" }, 0],
    ["outside", { mode: "outside", moveId: "neck" }, 0],
    ["snoozed", { mode: "snoozed", moveId: "neck" }, 0],
    ["nudge", { mode: "nudge", moveId: "neck" }, 500],
    ["paused", { mode: "paused", moveId: "side", pausedAt: 750 }, 2000],
    ["done", { mode: "done", moveId: "eyes" }, 1000],
  ];
  for (const [id, state, now] of states) assertFrame(id, { ...common, ...state }, now);

  assert.equal(Object.keys(expected).length, MOVES.length * 4 + states.length);
});
