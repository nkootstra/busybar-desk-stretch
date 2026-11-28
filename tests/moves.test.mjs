import assert from "node:assert/strict";
import { test } from "node:test";
import { backElements, canvasPaletteIsValid, drawFront } from "../src/art.js";
import { createCanvas } from "../src/canvas.js";
import { drawEyeBreak, frameForMove, paletteContainsAll, poseAt } from "../src/figure.js";
import { MOVES, ROUTINES } from "../src/moves.js";

test("all nine moves have a duration, instruction, and four or fewer keyframes", () => {
  assert.equal(MOVES.length, 9);
  for (const move of MOVES) {
    assert.ok(move.duration > 0);
    assert.ok(move.instruction.length > 10);
    assert.ok(move.frames.length <= 4);
    if (move.kind !== "eyes") assert.ok(move.frames.length >= 2);
  }
});

test("routines reference known moves and the default is a one-minute quick break", () => {
  const ids = new Set(MOVES.map((move) => move.id));
  for (const routine of Object.values(ROUTINES)) {
    assert.ok(routine.moves.length > 0);
    assert.ok(routine.moves.every((id) => ids.has(id)));
  }
  assert.deepEqual(ROUTINES.quick.moves, ["neck", "shrug", "reach", "eyes"]);
});

test("every sampled animation frame stays within the 16px palette canvas", () => {
  for (const move of MOVES) {
    for (let elapsed = 0; elapsed < 2000; elapsed += 125) {
      const cv = frameForMove(move, elapsed);
      assert.equal(cv.w, 16);
      assert.equal(cv.h, 16);
      assert.equal(paletteContainsAll(cv), true, move.id + " at " + elapsed);
      const pose = poseAt(move, elapsed);
      if (pose) {
        for (const [x, y] of Object.values(pose)) {
          assert.ok(x >= 0 && x < 16);
          assert.ok(y >= 0 && y < 16);
        }
      }
    }
  }
});

test("a pose snapshot stays unchanged after later frame calculations", () => {
  const first = poseAt(MOVES[0], 375);
  const snapshot = Object.fromEntries(Object.entries(first).map(([point, coordinates]) => [point, [...coordinates]]));
  poseAt(MOVES[0], 1750);
  frameForMove(MOVES[1], 1000);
  assert.deepEqual(first, snapshot);
});

test("backward clock movement holds animations at their first frame", () => {
  assert.deepEqual(poseAt(MOVES[0], -250), poseAt(MOVES[0], 0));
  assert.deepEqual(frameForMove(MOVES.find((move) => move.kind === "eyes"), -250), frameForMove(MOVES.find((move) => move.kind === "eyes"), 0));
});

test("front display remains a valid 72 by 16 XPM2 frame in every UI state", () => {
  const common = {
    routineId: "quick", moveId: "neck", stepIndex: 0, totalSteps: 4,
    stepStartedAt: 0, nextBreakAt: 0, nextBreakText: "10:00",
    workStart: "09:00", stats: { breaks: 1, minutes: 1, streak: 1 },
  };
  for (const mode of ["idle", "outside", "snoozed", "nudge", "routine", "paused", "done"]) {
    const xpm = drawFront({ ...common, mode }, 1000);
    const [width, height] = xpm.split("\n")[1].split(" ").map(Number);
    assert.equal(width, 72, mode);
    assert.equal(height, 16, mode);
    assert.equal(canvasPaletteIsValid(xpm), true, mode);
  }
});

test("the back display shows the complete instruction for every move within its line width", () => {
  for (const move of MOVES) {
    const lines = backElements({
      mode: "routine",
      routineId: "full",
      moveId: move.id,
      stepIndex: 0,
      totalSteps: 9,
      stats: { breaks: 0, minutes: 0, streak: 0 },
      workStart: "09:00",
      nextBreakAt: null,
      nextBreakText: "",
    }, 0).map((element) => element.text);
    assert.ok(lines.every((line) => line.length <= 23 && /^[\x20-\x7e]*$/.test(line)), move.id);
    assert.ok(lines.join(" ").includes(move.instruction), move.id);
  }
});

test("the eye move shows its window scene and the done state still shows a cheering person", () => {
  const common = {
    routineId: "quick",
    moveId: "eyes",
    stepIndex: 3,
    totalSteps: 4,
    stepStartedAt: 0,
    pausedAt: 0,
    nextBreakAt: null,
    nextBreakText: "",
    nextSnoozeText: "",
    workStart: "09:00",
    stats: { breaks: 1, minutes: 1, streak: 0 },
  };
  const pixels = (xpm) => {
    const rows = xpm.split("\n");
    const colors = Number(rows[1].split(" ")[2]);
    return rows.slice(2 + colors, 2 + colors + 16).map((row) => row.slice(0, 16)).join("");
  };
  const eyes = pixels(drawFront({ ...common, mode: "routine" }, 1000));
  assert.ok(eyes.includes("n"));
  assert.ok(eyes.includes("G"));

  const done = pixels(drawFront({ ...common, mode: "done" }, 1000));
  assert.ok(done.includes("f"));
  assert.ok(done.includes("c"));
});

test("the eye scene stays inside the pixel-person area beside the text", () => {
  const cv = createCanvas(72, 16);
  drawEyeBreak(cv, 0);
  assert.ok(cv.px.slice(0, 16).includes("n"));
  for (let y = 0; y < 16; y++) assert.equal(cv.px[y * 72 + 16], ".");
});

test("the eye scene clips to canvases smaller than its window", () => {
  const cv = createCanvas(8, 8);
  drawEyeBreak(cv, 500);
  assert.equal(cv.px.length, 64);
  assert.ok(cv.px.includes("n"));
  assert.ok(paletteContainsAll(cv));
});
