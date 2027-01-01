import assert from "node:assert/strict";
import { before, test } from "node:test";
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
  assert.equal(full.writes, 3);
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
  assert.equal(bar.writes, 3);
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

test("reopening the app keeps the reminder countdown without a write", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  assert.equal(first.text("back-4"), "Next: 09:30");
  const again = await launch(app, { time: "09:10", settings, store: first.store });
  assert.equal(again.text("back-4"), "Next: 09:30");
  assert.equal(again.writes, 0);
});

test("a reminder that fell due while the app was closed nudges on reopening", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  const again = await launch(app, { time: "09:40", settings, store: first.store });
  await again.advance(1000);
  assert.equal(again.text("back-0"), "A small reset");
});

test("a snooze continues after reopening the app", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  await first.advance(30 * 60000);
  await first.press("ok");
  const again = await launch(app, { time: "09:35", settings, store: first.store });
  assert.equal(again.text("back-0"), "Break reminder snoozed");
  assert.equal(again.text("back-1"), "Back at 09:40");
  await again.advance(5 * 60000);
  assert.equal(again.text("back-0"), "A small reset");
});

test("a schedule from an earlier day or another interval starts a new countdown", async () => {
  const first = await launch(app, { time: "09:00", settings: { interval: "30" } });
  const nextDay = await launch(app, { date: "2026-12-02", time: "09:05", settings: { interval: "30" }, store: first.store });
  await nextDay.advance(1000);
  assert.equal(nextDay.text("back-0"), "Quick routine");
  assert.equal(nextDay.text("back-4"), "Next: 09:35");
  const otherInterval = await launch(app, { time: "09:10", settings: { interval: "60" }, store: first.store });
  assert.equal(otherInterval.text("back-4"), "Next: 10:10");
});

test("a reminder moved to the next workday starts a new countdown when the app is reopened later that day", async () => {
  const settings = { interval: "30" };
  const evening = await launch(app, { time: "17:10", settings });
  const nextDay = await launch(app, { date: "2026-12-02", time: "11:00", settings, store: evening.store });
  await nextDay.advance(1000);
  assert.equal(nextDay.text("back-0"), "Quick routine");
  assert.equal(nextDay.text("back-4"), "Next: 11:30");
});

test("a restored snooze or reminder comes no later than a new one would", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  const farAway = (snoozed) => ({ schedule: JSON.stringify({ ...JSON.parse(first.store.schedule), at: 9e15, snoozed }) });
  const snooze = await launch(app, { time: "09:00", settings, store: farAway(true) });
  assert.equal(snooze.text("back-1"), "Back at 09:10");
  const reminder = await launch(app, { time: "09:00", settings, store: farAway(false) });
  assert.equal(reminder.text("back-4"), "Next: 09:30");
  const again = await launch(app, { time: "09:10", settings, store: reminder.store });
  assert.equal(again.text("back-4"), "Next: 09:30");
});

test("a reminder for the next work start nudges when the app was open that morning", async () => {
  const settings = { interval: "30" };
  const evening = await launch(app, { time: "20:00", settings });
  const morning = await launch(app, { date: "2026-12-02", time: "08:00", settings, store: evening.store });
  const again = await launch(app, { date: "2026-12-02", time: "09:10", settings, store: morning.store });
  await again.advance(1000);
  assert.equal(again.text("back-0"), "A small reset");
});

test("cancelling a routine with reminders off writes nothing", async () => {
  const bar = await launch(app, { settings: { interval: "off" } });
  const writes = bar.writes;
  await bar.press("start");
  await bar.press("back");
  assert.equal(bar.writes, writes);
});

test("a change of the work days starts a new countdown that later launches keep", async () => {
  const friday = await launch(app, { date: "2026-12-04", time: "17:10", settings: { interval: "30" } });
  const settings = { interval: "30", weekends: true };
  const saturday = await launch(app, { date: "2026-12-05", time: "10:00", settings, store: friday.store });
  assert.equal(saturday.text("back-4"), "Next: 10:30");
  const later = await launch(app, { date: "2026-12-05", time: "10:20", settings, store: saturday.store });
  assert.equal(later.text("back-4"), "Next: 10:30");
});

test("a reminder saved before the work hours changed is not restored", async () => {
  const first = await launch(app, { time: "11:45", settings: { interval: "30" } });
  const shorter = await launch(app, { time: "11:50", settings: { interval: "30", work_end: "12:00" }, store: first.store });
  assert.equal(shorter.text("back-4"), "Next: 09:00");
});

test("reminders turned off and on again start a new countdown", async () => {
  const first = await launch(app, { time: "09:00", settings: { interval: "30" } });
  const off = await launch(app, { time: "09:10", settings: { interval: "off" }, store: first.store });
  const offAgain = await launch(app, { time: "09:20", settings: { interval: "off" }, store: off.store });
  assert.equal(offAgain.writes, 0);
  const on = await launch(app, { time: "09:45", settings: { interval: "30" }, store: offAgain.store });
  await on.advance(1000);
  assert.equal(on.text("back-4"), "Next: 10:15");
});

test("Back on a nudge starts a new countdown for the next launch", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  await first.advance(30 * 60000);
  await first.press("back");
  assert.equal(first.alive, false);
  const again = await launch(app, { time: "09:40", settings, store: first.store });
  await again.advance(1000);
  assert.equal(again.text("back-4"), "Next: 10:00");
});

test("an unreadable saved schedule starts a new countdown", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "08:50", settings });
  const wrongTime = JSON.stringify({ ...JSON.parse(first.store.schedule), at: "soon" });
  for (const schedule of ["{", "42", wrongTime]) {
    const bar = await launch(app, { time: "09:00", settings, store: { schedule } });
    assert.equal(bar.text("back-4"), "Next: 09:30");
    assert.deepEqual(bar.errors, []);
  }
});

test("a reminder that fell due while the app was closed still waits for a running BUSY timer", async () => {
  const settings = { interval: "30" };
  const first = await launch(app, { time: "09:00", settings });
  const again = await launch(app, {
    time: "09:40",
    settings,
    store: first.store,
    busySnapshot: { snapshot: { type: "SIMPLE", is_paused: false, time_left_ms: 60000 } },
  });
  await again.advance(1000);
  assert.notEqual(again.text("back-0"), "A small reset");
  again.busySnapshot = { snapshot: { type: "NOT_STARTED" } };
  await again.advance(30000);
  assert.equal(again.text("back-0"), "A small reset");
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
