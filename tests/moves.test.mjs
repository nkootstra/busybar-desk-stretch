import assert from "node:assert/strict";
import { test } from "node:test";
import { backElements, canvasPaletteIsValid, drawFront } from "../src/art.js";
import { createCanvas } from "../src/canvas.js";
import { drawEyeBreak, eyeBreakKey, frameForMove, paletteContainsAll, poseAt, poseKey } from "../src/figure.js";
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
    for (let elapsed = 0; elapsed < 4000; elapsed += 125) {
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

test("every keyframe shows at its own time", () => {
  for (const move of MOVES) {
    for (const frame of move.frames) assert.deepEqual(poseAt(move, frame.at * 2000), frame.joints, move.id + " at " + frame.at);
  }
});

test("a move repeats once its last keyframe has returned to the first pose", () => {
  for (const move of MOVES.filter((m) => m.frames.length)) {
    const loop = Math.max(1, Math.ceil(move.frames.at(-1).at)) * 2000;
    for (let t = 0; t < loop; t += 125) assert.deepEqual(poseAt(move, t + loop), poseAt(move, t), move.id + " at " + t);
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

const backState = {
  routineId: "quick", moveId: "neck", stepIndex: 0, totalSteps: 4,
  stats: { breaks: 2, minutes: 3, streak: 4 }, workStart: "09:00",
  nextBreakAt: 600000, nextBreakText: "10:00", nextSnoozeText: "09:40",
};
const backModes = ["idle", "outside", "snoozed", "nudge", "routine", "paused", "done"];

test("every back screen sends all six lines so a shorter screen clears the previous one", () => {
  for (const showStreak of [true, false]) {
    for (const mode of backModes) {
      const elements = backElements({ ...backState, mode, showStreak }, 0);
      assert.deepEqual(elements.map((element) => element.id), ["back-0", "back-1", "back-2", "back-3", "back-4", "back-5"], mode);
      assert.ok(elements.every((element) => /^[\x20-\x7e]+$/.test(element.text)), mode);
    }
  }
});

test("the streak line appears on the back display only while the streak is shown", () => {
  for (const mode of ["idle", "outside", "snoozed", "done"]) {
    const shown = backElements({ ...backState, mode }, 0).map((element) => element.text);
    const hidden = backElements({ ...backState, mode, showStreak: false }, 0).map((element) => element.text);
    assert.ok(shown.includes("Streak: 4 days"), mode);
    assert.ok(!hidden.some((line) => line.startsWith("Streak")), mode);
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

test("the eye backdrop rows match the original procedural drawing", () => {
  const expected = createCanvas(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) expected.px[y * 16 + x] = "n";
  for (let x = 1; x < 15; x++) {
    expected.px[16 + x] = "s";
    expected.px[14 * 16 + x] = "s";
  }
  for (let y = 1; y < 15; y++) {
    expected.px[y * 16 + 1] = "s";
    expected.px[y * 16 + 14] = "s";
  }
  expected.px[2 * 16 + 8] = "s";
  expected.px[13 * 16 + 8] = "s";
  for (let x = 2; x < 14; x++) expected.px[(10 + ((x * 3) % 2)) * 16 + x] = "g";
  for (const x of [3, 6, 11, 13]) {
    expected.px[9 * 16 + x] = "G";
    expected.px[10 * 16 + x - 1] = "G";
    expected.px[10 * 16 + x + 1] = "G";
    expected.px[11 * 16 + x] = "G";
  }
  for (const x of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const birdX = 3 + Math.floor((x * 250) / 250);
    if (birdX > 10) continue;
    const actual = frameForMove(MOVES.find((move) => move.kind === "eyes"), x * 250);
    for (let y = 0; y < 16; y++) {
      const row = actual.px.slice(y * 16, y * 16 + 16).join("");
      for (let px = 0; px < 16; px++) {
        if (px === birdX && y === 5 || px === birdX + 1 && y === 4 || px === birdX + 2 && y === 5) continue;
        assert.equal(row[px], expected.px[y * 16 + px], `phase ${x}, y ${y}, x ${px}`);
      }
    }
  }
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

test("equal pose keys draw equal figures", () => {
  const pixelsByKey = new Map();
  for (const move of MOVES) {
    for (const cheer of [false, true]) {
      for (let elapsed = 0; elapsed <= 4000; elapsed += 25) {
        const key = move.kind === "eyes" ? "eyes " + eyeBreakKey(elapsed) : poseKey(move, elapsed, cheer);
        const pixels = frameForMove(move, elapsed, cheer).px.join("");
        if (pixelsByKey.has(key)) assert.equal(pixelsByKey.get(key), pixels, move.id + " at " + elapsed + " key " + key);
        else pixelsByKey.set(key, pixels);
      }
    }
  }
  assert.ok(pixelsByKey.size > 30);
});
