import assert from "node:assert/strict";
import { before, test } from "node:test";
import { builtApp, launch } from "../tools/sim.mjs";

let app;
before(async () => {
  app = await builtApp();
});

function backLines(bar) {
  return Array.from({ length: 6 }, (_, index) => bar.text("back-" + index));
}

test("a nudge clears the idle lines it does not use on the back display", async () => {
  const bar = await launch(app, { settings: { interval: "30" } });
  await bar.advance(30 * 60000);
  assert.deepEqual(backLines(bar), ["A small reset", "Try Quick", "Start: begin", "OK: snooze 10 min", " ", " "]);
});

test("with the streak hidden, the back display skips it and the streak still counts", async () => {
  const bar = await launch(app, { settings: { interval: "off", streak: false } });
  assert.deepEqual(backLines(bar), ["Quick routine", "0 breaks today", "0 minutes moved", "Reminders off", "Wheel: pick  Start: go", " "]);
  await bar.press("start");
  await bar.advance(70000);
  assert.deepEqual(backLines(bar), ["Nice work!", "1 breaks today", "1 minutes moved", " ", " ", " "]);
  assert.equal(JSON.parse(bar.store.stats).streak, 1);
  assert.deepEqual(bar.errors, []);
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
