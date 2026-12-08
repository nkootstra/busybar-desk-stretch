import assert from "node:assert/strict";
import { test } from "node:test";
import { backElements, backInputs } from "../src/art.js";
import { MOVES, ROUTINES } from "../src/moves.js";

const MODES = ["routine", "paused", "nudge", "done", "outside", "snoozed", "idle"];
const CHOICES = { mode: MODES, routineId: Object.keys(ROUTINES), moveId: MOVES.map((move) => move.id) };

function baseState(mode) {
  return {
    mode,
    routineId: "full",
    moveId: "side",
    stepIndex: 3,
    totalSteps: 9,
    stepStartedAt: 1000,
    pausedAt: 2000,
    stats: { date: "2026-12-01", breaks: 2, minutes: 3, streak: 4, qualifiedDate: "2026-11-30" },
    workStart: "09:00",
    nextBreakAt: 600000,
    nextBreakText: "09:10",
    nextSnoozeText: "09:20",
    showStreak: true,
    nextBreakDay: "",
    workStartDay: "MON",
    nextSnoozeDay: "TUE",
    interval: 60,
    now: 5000,
  };
}

function otherValues(key, value) {
  if (key in CHOICES) return CHOICES[key].filter((choice) => choice !== value);
  if (value === null) return [1];
  if (typeof value === "number") return [value + 1, null];
  if (typeof value === "string") return [value + "x", ""];
  if (typeof value === "boolean") return [!value];
  return [];
}

const lines = (state) => backElements(state, state.now).map((element) => element.text).join("\n");

test("the back inputs change whenever the back lines change", () => {
  let changes = 0;
  for (const mode of MODES) {
    const base = baseState(mode);
    const variants = [];
    for (const [key, value] of Object.entries(base)) {
      if (key !== "stats") for (const other of otherValues(key, value)) variants.push([key, { ...base, [key]: other }]);
    }
    for (const [key, value] of Object.entries(base.stats)) {
      for (const other of otherValues(key, value)) variants.push(["stats." + key, { ...base, stats: { ...base.stats, [key]: other } }]);
    }
    for (const [key, state] of variants) {
      if (lines(state) === lines(base)) continue;
      changes++;
      assert.notEqual(backInputs(state), backInputs(base), mode + ": " + key);
    }
  }
  assert.ok(changes > 30);
});
