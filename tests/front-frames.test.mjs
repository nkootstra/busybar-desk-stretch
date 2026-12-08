import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drawFront } from "../src/art.js";
import { createCanvas, disc, text } from "../src/canvas.js";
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

test("the countdown matches direct text for every second", () => {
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

function assertFrontText(xpm, x, y, value, color, width) {
  const actualRows = xpmRows(xpm);
  const expectedCanvas = createCanvas(72, 16);
  text(expectedCanvas, x, y, value, color);
  for (let row = y; row < y + 5; row++) {
    assert.equal(actualRows[row].slice(x, x + width), expectedCanvas.px.slice(row * 72 + x, row * 72 + x + width).join(""));
  }
}

function assertFrontDots(xpm, x, y, count, total, gap, radius) {
  const actualRows = xpmRows(xpm);
  const expectedCanvas = createCanvas(72, 16);
  for (let i = 0; i < total; i++) disc(expectedCanvas, x + i * gap, y, radius, i < count ? "G" : "K");
  for (let row = y - radius; row <= y + radius; row++) {
    assert.equal(actualRows[row].slice(x - radius, x + total * gap), expectedCanvas.px.slice(row * 72 + x - radius, row * 72 + x + total * gap).join(""));
  }
}

test("the idle countdown matches direct text for every configured interval", () => {
  for (const minutes of [30, 45, 60, 90]) {
    const state = {
      ...common,
      mode: "idle",
      moveId: "neck",
      interval: minutes,
      nextBreakAt: minutes * 60000,
    };
    assertFrontText(drawFront(state, 0), 18, 1, "NEXT IN " + minutes + "M", "w", 50);
  }
});

test("a reminder further away than the interval shows its clock time and a far weekday", () => {
  const state = { ...common, mode: "idle", moveId: "neck", interval: 45, nextBreakAt: 46 * 60000, nextBreakText: "10:00" };
  assertFrontText(drawFront({ ...state, nextBreakDay: "" }, 0), 18, 1, "NEXT AT 10:00", "w", 54);
  assertFrontText(drawFront({ ...state, nextBreakDay: "MON" }, 0), 18, 1, "MON 10:00", "w", 54);
});

test("off hours show a far work start as its weekday and time", () => {
  const xpm = drawFront({ ...common, mode: "outside", moveId: "neck", workStart: "10:00", workStartDay: "MON" }, 0);
  assertFrontText(xpm, 18, 9, "MON 10:00", "w", 54);
});

test("the paused label matches direct text for every move", () => {
  for (const [stepIndex, move] of MOVES.entries()) {
    const xpm = drawFront({ ...common, mode: "paused", moveId: move.id, stepIndex, pausedAt: 750 }, 2000);
    assertFrontText(xpm, 18, 1, move.label, "K", 54);
    assertFrontText(xpm, 18, 9, "PAUSED", "y", 54);
  }
});

test("today's dots match direct dot drawing for every break count", () => {
  for (let breaks = 0; breaks <= 7; breaks++) {
    const xpm = drawFront({ ...common, mode: "idle", moveId: "neck", stats: { ...common.stats, breaks } }, 0);
    assertFrontDots(xpm, 20, 12, breaks, 6, 7, 2);
  }
});

test("done-screen counts match direct text for any count", () => {
  for (const count of [0, 7, 99, 100, 1.5]) {
    const state = {
      ...common,
      mode: "done",
      moveId: "eyes",
      stats: { ...common.stats, breaks: count, streak: count },
    };
    const xpm = drawFront(state, 1000);
    assertFrontText(xpm, 18, 1, "NICE! " + count + " TODAY", "G", 54);
    assertFrontText(xpm, 18, 9, "STREAK " + count + "D", "s", 54);
  }
});

test("a hidden streak leaves the second line of the done screen empty", () => {
  const xpm = drawFront({ ...common, mode: "done", moveId: "eyes", showStreak: false }, 1000);
  assertFrontText(xpm, 18, 1, "NICE! 1 TODAY", "G", 54);
  const rows = xpmRows(xpm);
  for (let row = 9; row < 14; row++) assert.equal(rows[row].slice(18), ".".repeat(54));
});

test("the routine dots match direct dot drawing for every step of 4 and 9 step routines", () => {
  for (const total of [4, 9]) {
    for (let count = 1; count <= total; count++) {
      const routine = { ...common, mode: "routine", moveId: "neck", stepIndex: count - 1, totalSteps: total };
      assertFrontDots(drawFront(routine, 1000), 34, 14, count, total, 4, 1);
    }
  }
});

test("dots match direct drawing for counts outside the usual range", () => {
  const routine = {
    ...common,
    mode: "routine",
    moveId: "neck",
    stepIndex: 2,
    totalSteps: 5,
  };
  assertFrontDots(drawFront(routine, 1000), 34, 14, 3, 5, 4, 1);

  const idle = {
    ...common,
    mode: "idle",
    moveId: "neck",
    nextBreakAt: 600000,
    stats: { ...common.stats, breaks: 7 },
  };
  assertFrontDots(drawFront(idle, 0), 20, 12, 7, 6, 7, 2);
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

const MODES = ["routine", "paused", "done", "nudge", "snoozed", "outside", "idle", "off"];

test("no front state draws in columns 16 and 17", () => {
  for (const mode of MODES) {
    for (const [stepIndex, move] of MOVES.entries()) {
      for (let now = 0; now <= 8000; now += 25) {
        const state = { ...common, mode: mode === "off" ? "idle" : mode, moveId: move.id, stepIndex, pausedAt: now >> 1 };
        if (mode === "off") state.nextBreakAt = null;
        const rows = xpmRows(drawFront(state, now));
        assert.equal(rows.some((row) => row.slice(16, 18) !== ".."), false, mode + " " + move.id + " at " + now);
      }
    }
  }
});
