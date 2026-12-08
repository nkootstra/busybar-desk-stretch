import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createCanvas, text } from "../src/canvas.js";
import { builtApp, launch } from "../tools/sim.mjs";

let app;
before(async () => {
  app = await builtApp();
});

test("launch draws an idle reminder and exposes today's stats on the back display", async () => {
  const bar = await launch(app, { date: "2026-11-30", time: "09:00" });
  assert.equal(bar.text("back-0"), "Quick routine");
  assert.equal(bar.text("back-1"), "0 breaks today");
  assert.equal(bar.front.length, 16);
  assert.equal(bar.front[0].length, 72);
  assert.equal(bar.text("back-4"), "Next: 10:00");
});

test("Start runs the selected routine, pause freezes it, and Start resumes", async () => {
  const bar = await launch(app);
  await bar.press("start");
  assert.equal(bar.text("back-1"), "Neck tilt");
  await bar.advance(4000);
  await bar.press("start");
  assert.equal(bar.text("back-4"), "Start: resume");
  const paused = bar.front.join("\n");
  await bar.advance(65000);
  assert.equal(bar.front.join("\n"), paused);
  await bar.press("start");
  assert.equal(bar.text("back-4"), "Start: pause  OK: next");
  await bar.advance(17000);
  assert.equal(bar.text("back-1"), "Shoulder shrug");
  assert.deepEqual(bar.errors, []);
});

test("wheel skips both directions and OK advances to the next move", async () => {
  const bar = await launch(app);
  await bar.press("start");
  await bar.wheel(1);
  assert.equal(bar.text("back-1"), "Shoulder shrug");
  await bar.wheel(-1);
  assert.equal(bar.text("back-1"), "Neck tilt");
  await bar.press("ok");
  assert.equal(bar.text("back-1"), "Shoulder shrug");
});

test("the wheel selects a routine while idle, and Full reset completes all nine moves", async () => {
  const selected = await launch(app);
  await selected.wheel(1);
  assert.equal(selected.text("back-0"), "Wrists & hands routine");
  await selected.press("start");
  assert.equal(selected.text("back-1"), "Wrist circles");

  const full = await launch(app, { settings: { routine: "full", sound: false } });
  await full.press("start");
  await full.advance(172000);
  assert.equal(full.text("back-0"), "Nice work!");
  assert.equal(JSON.parse(full.store.stats).minutes, 3);
  assert.equal(full.writes, 1);
});

test("finishing Quick stores one daily completion and shows the done state", async () => {
  const bar = await launch(app);
  await bar.press("start");
  await bar.advance(70000);
  assert.equal(bar.text("back-0"), "Nice work!");
  assert.equal(bar.store.stats, JSON.stringify({
    date: "2026-12-01",
    breaks: 1,
    minutes: 1,
    streak: 0,
    qualifiedDate: "",
  }));
  assert.equal(bar.writes, 1);
  assert.deepEqual(bar.errors, []);
});

test("Back cancels a routine without recording it, then quits when idle", async () => {
  const bar = await launch(app);
  await bar.press("start");
  await bar.advance(3000);
  await bar.press("back");
  assert.equal(bar.store.stats, undefined);
  assert.equal(bar.text("back-0"), "Quick routine");
  await bar.press("back");
  assert.equal(bar.alive, false);
});

test("a due reminder waits for an active BUSY timer and nudges once it ends", async () => {
  const bar = await launch(app, {
    settings: { interval: "30" },
    busySnapshot: { snapshot: { type: "SIMPLE", is_paused: false, time_left_ms: 60000 } },
  });
  await bar.advance(30 * 60000);
  assert.notEqual(bar.text("back-0"), "A small reset");
  bar.busySnapshot = { snapshot: { type: "NOT_STARTED" } };
  await bar.advance(30000);
  assert.equal(bar.text("back-0"), "A small reset");
  assert.deepEqual(bar.sounds, ["shared/sounds/calendar_event_starts.snd"]);
});

test("a nudge glows again every thirty seconds without repeating its chime", async () => {
  const bar = await launch(app, { settings: { interval: "30" } });
  await bar.advance(30 * 60000);
  assert.equal(bar.lights.length, 1);
  const drawsBefore = bar.draws;
  await bar.advance(30000);
  assert.equal(bar.lights.length, 2);
  assert.ok(bar.draws > drawsBefore, "the second glow must be sent with a valid draw request");
  assert.deepEqual(bar.sounds, ["shared/sounds/calendar_event_starts.snd"]);
  assert.deepEqual(bar.errors, []);
});

test("a paused BUSY timer does not block the reminder", async () => {
  const bar = await launch(app, {
    settings: { interval: "30" },
    busySnapshot: { snapshot: { type: "SIMPLE", is_paused: true, time_left_ms: 60000 } },
  });
  await bar.advance(30 * 60000);
  assert.equal(bar.text("back-0"), "A small reset");
});

test("OK snoozes a due reminder for ten minutes", async () => {
  const bar = await launch(app, { settings: { interval: "30" } });
  await bar.advance(30 * 60000);
  assert.equal(bar.text("back-0"), "A small reset");
  await bar.press("ok");
  assert.equal(bar.text("back-0"), "Break reminder snoozed");
  assert.equal(bar.text("back-1"), "Back at 09:40");
  await bar.advance(9 * 60000);
  assert.notEqual(bar.text("back-0"), "A small reset");
  await bar.advance(60000);
  assert.equal(bar.text("back-0"), "A small reset");
});

test("outside work hours stay quiet until the configured workday starts", async () => {
  const bar = await launch(app, {
    time: "08:00",
    settings: { interval: "30", work_start: "09:00", work_end: "17:30" },
  });
  assert.equal(bar.text("back-0"), "Outside work hours");
  await bar.advance(60 * 60000);
  assert.equal(bar.text("back-0"), "A small reset");
});

test("interval off disables reminders but Start still runs a routine", async () => {
  const bar = await launch(app, { settings: { interval: "off" } });
  assert.equal(bar.text("back-0"), "Quick routine");
  await bar.advance(2 * 60 * 60000);
  assert.deepEqual(bar.sounds, []);
  await bar.press("start");
  assert.equal(bar.text("back-1"), "Neck tilt");
});

test("sound and glow settings can both be disabled", async () => {
  const bar = await launch(app, { settings: { interval: "30", sound: false, glow: false } });
  await bar.advance(30 * 60000);
  assert.equal(bar.text("back-0"), "A small reset");
  assert.deepEqual(bar.sounds, []);
  assert.deepEqual(bar.lights, []);
});

test("a refused display draw is retried with the complete screen", async () => {
  const bar = await launch(app, { drawStatus: 409 });
  assert.equal(bar.front, null);
  bar.drawStatus = 200;
  await bar.advance(60000);
  assert.equal(bar.front.length, 16);
  assert.equal(bar.text("back-0"), "Quick routine");
});

test("Back in idle releases the input listener and timer", async () => {
  const bar = await launch(app);
  assert.equal(bar.alive, true);
  await bar.press("back");
  assert.equal(bar.alive, false);
  const draws = bar.draws;
  await bar.advance(5000);
  assert.equal(bar.draws, draws);
  assert.deepEqual(bar.errors, []);
});

test("unchanged idle minutes do not redraw the displays", async () => {
  const bar = await launch(app);
  const draws = bar.draws;
  await bar.advance(10000);
  assert.equal(bar.draws, draws);
});

test("routine frames start every 125 ms while the display takes 50 ms to answer", async () => {
  const bar = await launch(app, { drawMs: 50 });
  await bar.press("start");
  const from = bar.drawTimes.length;
  await bar.advance(2000);
  const times = bar.drawTimes.slice(from);
  assert.ok(times.length >= 3, "frames drawn: " + times.length);
  for (const at of times) assert.equal((at - times[0]) % 125, 0, "frame at +" + (at - times[0]) + " ms");
});

test("a routine sends the info part only when its second changes", async () => {
  const bar = await launch(app);
  await bar.press("start");
  const before = bar.sent.length;
  await bar.advance(3000);
  const sent = bar.sent.slice(before);
  const info = sent.filter((ids) => ids.includes("info")).length;
  assert.ok(info >= 3 && info <= 4, "info sent " + info + " times");
  assert.ok(sent.some((ids) => ids.includes("fig") && !ids.includes("info")), "no figure frame without the info part");
});

test("pausing a routine shows PAUSED in the same refresh", async () => {
  const bar = await launch(app);
  await bar.press("start");
  await bar.advance(4000);
  await bar.press("start");
  const expected = createCanvas(72, 16);
  text(expected, 18, 9, "PAUSED", "y");
  for (let row = 9; row < 14; row++) assert.equal(bar.front[row].slice(18), expected.px.slice(row * 72 + 18, (row + 1) * 72).join(""));
});

test("a refused routine draw sends both front parts again", async () => {
  const bar = await launch(app);
  await bar.press("start");
  await bar.advance(1000);
  bar.drawStatus = 409;
  await bar.advance(1000);
  const before = bar.sent.length;
  bar.drawStatus = 200;
  await bar.advance(250);
  assert.ok(bar.sent.length > before);
  for (const id of ["fig", "info", "back-0"]) assert.ok(bar.sent[before].includes(id), id);
});

test("after another client clears the display, the next idle change sends the whole screen", async () => {
  const bar = await launch(app);
  bar.clearDisplay();
  await bar.advance(60000);
  assert.deepEqual(Object.keys(bar.frontParts).sort(), ["fig", "info"]);
  assert.equal(bar.text("back-0"), "Quick routine");
});

test("a nudge without glow sends the whole screen every thirty seconds", async () => {
  const bar = await launch(app, { settings: { interval: "30", glow: false } });
  await bar.advance(30 * 60000);
  bar.clearDisplay();
  await bar.advance(30000);
  assert.deepEqual(Object.keys(bar.frontParts).sort(), ["fig", "info"]);
  assert.equal(bar.text("back-0"), "A small reset");
  assert.deepEqual(bar.lights, []);
});

test("the nudge glow sends the whole screen again", async () => {
  const bar = await launch(app, { settings: { interval: "30" } });
  await bar.advance(30 * 60000);
  bar.clearDisplay();
  await bar.advance(30000);
  assert.deepEqual(Object.keys(bar.frontParts).sort(), ["fig", "info"]);
  assert.equal(bar.text("back-0"), "A small reset");
});

test("a reminder moved past the workday end shows its time, with the weekday when days away", async () => {
  const settings = { interval: "45", work_start: "09:00", work_end: "17:30", weekends: false };
  for (const [date, label, next] of [["2026-12-03", "NEXT AT 09:00", "Next: 09:00"], ["2026-12-04", "MON 09:00", "Next: Mon 09:00"]]) {
    const bar = await launch(app, { date, time: "17:00", settings });
    const expected = createCanvas(72, 16);
    text(expected, 18, 1, label, "w");
    for (let row = 1; row < 6; row++) {
      assert.equal(bar.front[row].slice(18), expected.px.slice(row * 72 + 18, row * 72 + 72).join(""), date + " row " + row);
    }
    assert.equal(bar.text("back-4"), next);
  }
});

test("off hours name the weekday of a work start two or more days away", async () => {
  const settings = { work_start: "09:00", work_end: "17:30", weekends: false };
  for (const [date, label, line] of [["2026-12-04", "MON 09:00", "See you Mon at 09:00"], ["2026-12-06", "SEE YOU 09:00", "See you at 09:00"]]) {
    const bar = await launch(app, { date, time: "18:00", settings });
    const expected = createCanvas(72, 16);
    text(expected, 18, 9, label, "w");
    for (let row = 9; row < 14; row++) {
      assert.equal(bar.front[row].slice(18), expected.px.slice(row * 72 + 18, row * 72 + 72).join(""), date + " row " + row);
    }
    assert.equal(bar.text("back-1"), line);
  }
});

test("a snooze that rolls past the workday end names the weekday it ends on", async () => {
  const bar = await launch(app, {
    date: "2026-12-04",
    time: "16:55",
    settings: { interval: "30", work_start: "09:00", work_end: "17:30", weekends: false },
  });
  await bar.advance(30 * 60000);
  assert.equal(bar.text("back-0"), "A small reset");
  await bar.press("ok");
  assert.equal(bar.text("back-1"), "Back Mon at 09:00");
});
