import assert from "node:assert/strict";
import { test } from "node:test";
import { INFO_X, drawFigurePart, drawFront, drawInfoPart, infoKey } from "../src/art.js";
import { MOVES } from "../src/moves.js";

const MODES = ["routine", "paused", "done", "nudge", "snoozed", "outside", "idle", "off"];

function frontState(mode, stepIndex, now) {
  const state = {
    mode: mode === "off" ? "idle" : mode,
    routineId: "full",
    moveId: MOVES[stepIndex].id,
    stepIndex,
    totalSteps: 9,
    stepStartedAt: 0,
    pausedAt: now >> 1,
    nudgeStartedAt: 0,
    nextBreakAt: mode === "off" ? null : 600000,
    nextBreakText: "09:10",
    nextSnoozeText: "09:10",
    workStart: "09:00",
    stats: { breaks: 2, minutes: 2, streak: 1 },
  };
  return state;
}

function rows(xpm) {
  const lines = xpm.split("\n");
  const [width, height, colors] = lines[1].split(" ").map(Number);
  return { width, rows: lines.slice(2 + colors, 2 + colors + height) };
}

test("the figure and info parts make up the whole front in every state", () => {
  assert.equal(INFO_X, 16);
  for (const mode of MODES) {
    for (let stepIndex = 0; stepIndex < MOVES.length; stepIndex++) {
      for (let now = 0; now <= 4000; now += 125) {
        const state = frontState(mode, stepIndex, now);
        const figure = rows(drawFigurePart(state, now));
        const info = rows(drawInfoPart(state, now));
        assert.equal(figure.width, 16);
        assert.equal(info.width, 56);
        const whole = rows(drawFront(state, now)).rows;
        assert.deepEqual(figure.rows.map((row, y) => row + info.rows[y]), whole, mode + " " + MOVES[stepIndex].id + " at " + now);
      }
    }
  }
});

test("the info key changes exactly when the info pixels change", () => {
  const pixelsByKey = new Map();
  const keyByPixels = new Map();
  const check = (state, now) => {
    const key = infoKey(state, now);
    const pixels = drawInfoPart(state, now);
    if (pixelsByKey.has(key)) assert.equal(pixelsByKey.get(key), pixels, "one key, other pixels: " + key);
    else pixelsByKey.set(key, pixels);
    if (keyByPixels.has(pixels)) assert.equal(keyByPixels.get(pixels), key, "one picture, other keys: " + key);
    else keyByPixels.set(pixels, key);
  };
  for (const mode of MODES) {
    for (let stepIndex = 0; stepIndex < MOVES.length; stepIndex++) {
      for (let now = 0; now <= 3000; now += 125) check(frontState(mode, stepIndex, now), now);
    }
  }
  for (let now = 480000; now <= 660000; now += 15000) check(frontState("idle", 0, now), now);
  assert.ok(pixelsByKey.size > 40);
});
