import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drawFront } from "../src/art.js";
import { createCanvas, text } from "../src/canvas.js";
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

function xpmRows(xpm) {
  const lines = xpm.split("\n");
  const colors = Number(lines[1].split(" ")[2]);
  return lines.slice(2 + colors, 2 + colors + 16);
}

function assertCountdownPixels(seconds) {
  const state = {
    ...common,
    mode: "routine",
    moveId: "march",
    stepIndex: 8,
    totalSteps: 9,
    stepStartedAt: 0,
  };
  const actualRows = xpmRows(drawFront(state, (30 - seconds) * 1000));
  const expectedCanvas = createCanvas(72, 16);
  text(expectedCanvas, 18, 9, "0:" + String(seconds).padStart(2, "0"), "y");
  for (let row = 9; row < 14; row++) {
    assert.equal(actualRows[row].slice(18, 34), expectedCanvas.px.slice(row * 72 + 18, row * 72 + 34).join(""));
  }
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

test("cached countdown sprites match the font for every second and its fallback", () => {
  for (let seconds = 0; seconds <= 30; seconds++) assertCountdownPixels(seconds);

  const march = MOVES.find((move) => move.id === "march");
  const originalDuration = march.duration;
  try {
    march.duration = 31;
    const actualRows = xpmRows(drawFront({
      ...common,
      mode: "routine",
      moveId: "march",
      stepIndex: 8,
      totalSteps: 9,
      stepStartedAt: 0,
    }, 0));
    const expectedCanvas = createCanvas(72, 16);
    text(expectedCanvas, 18, 9, "0:31", "y");
    for (let row = 9; row < 14; row++) {
      assert.equal(actualRows[row].slice(18, 34), expectedCanvas.px.slice(row * 72 + 18, row * 72 + 34).join(""));
    }
  } finally {
    march.duration = originalDuration;
  }
});

test("a backward clock jump keeps the current move at its first frame and full countdown", () => {
  const state = {
    ...common,
    mode: "routine",
    moveId: "neck",
    stepIndex: 0,
    stepStartedAt: 1000,
  };
  assert.equal(
    drawFront(state, 0),
    drawFront({ ...state, stepStartedAt: 0 }, 0),
  );
});
