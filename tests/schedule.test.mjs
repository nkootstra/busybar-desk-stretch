import assert from "node:assert/strict";
import { test } from "node:test";
import {
  intervalMinutes,
  laterWeekday,
  localDate,
  nextAllowedTime,
  nextBreakAt,
  nextWorkStart,
  parseClock,
  parseOffset,
  snoozeUntil,
  streakThreshold,
  formatClock,
  updateStats,
  withinWorkHours,
} from "../src/schedule.js";

const work = { interval: "60", work_start: "09:00", work_end: "17:30", weekends: false };
const at = (value) => Date.parse(value + "Z");

test("work hours include the start and exclude the end", () => {
  assert.equal(withinWorkHours(localDate(at("2026-11-30T09:00")), work), true);
  assert.equal(withinWorkHours(localDate(at("2026-11-30T17:29")), work), true);
  assert.equal(withinWorkHours(localDate(at("2026-11-30T17:30")), work), false);
});

test("weekends are skipped unless enabled", () => {
  assert.equal(withinWorkHours(localDate(at("2026-11-28T10:00")), work), false);
  assert.equal(withinWorkHours(localDate(at("2026-11-28T10:00")), { ...work, weekends: true }), true);
  assert.equal(nextWorkStart(at("2026-11-27T18:00"), work), at("2026-11-30T09:00"));
});

test("next reminder rolls past the workday end to the next workday", () => {
  assert.equal(nextBreakAt(at("2026-11-30T17:00"), work), at("2026-12-01T09:00"));
  assert.equal(nextBreakAt(at("2026-11-30T09:00"), work), at("2026-11-30T10:00"));
});

test("snooze adds ten minutes but never schedules outside work hours", () => {
  assert.equal(snoozeUntil(at("2026-11-30T10:00"), work), at("2026-11-30T10:10"));
  assert.equal(snoozeUntil(at("2026-11-30T17:25"), work), at("2026-12-01T09:00"));
});

test("settings accept only valid clocks and known reminder intervals", () => {
  assert.equal(parseClock("17:30", 0), 1050);
  assert.equal(parseClock("24:00", 540), 540);
  assert.equal(intervalMinutes({ interval: "45" }), 45);
  assert.equal(intervalMinutes({ interval: "off" }), 0);
  assert.equal(intervalMinutes({ interval: "unexpected" }), 60);
  assert.equal(parseOffset("2026-11-30T09:00:00-05:30"), -330);
});

test("the bar's timezone offset decides whether the same UTC instant is within work hours", () => {
  const morning = at("2026-11-30T08:30");
  assert.equal(withinWorkHours(localDate(morning, 60), work), true); // 09:30 local
  assert.equal(withinWorkHours(localDate(morning, 0), work), false); // 08:30 local

  const evening = at("2026-11-30T16:29");
  assert.equal(withinWorkHours(localDate(evening, 60), work), true); // 17:29 local
  assert.equal(withinWorkHours(localDate(evening, 120), work), false); // 18:29 local
});

test("an offset change across midnight moves the local date and weekend decision", () => {
  const utc = at("2026-11-27T22:30");
  assert.equal(localDate(utc, 60).getUTCDay(), 5); // Friday 23:30
  assert.equal(localDate(utc, 120).getUTCDay(), 6); // Saturday 00:30
  assert.equal(localDate(utc, 60).toISOString().slice(0, 10), "2026-11-27");
  assert.equal(localDate(utc, 120).toISOString().slice(0, 10), "2026-11-28");
  assert.equal(withinWorkHours(localDate(utc, 120), work), false);
  assert.equal(nextAllowedTime(localDate(utc, 120), work), at("2026-11-30T09:00"));
});

test("the next workday stays in local clock terms when the bar refreshes its offset", () => {
  const utcNow = at("2026-11-30T17:00");
  const before = localDate(utcNow, 60); // 18:00 local
  const after = localDate(utcNow, 120); // 19:00 local
  for (const local of [before, after]) {
    const next = nextAllowedTime(local, work);
    assert.equal(formatClock(new Date(next).getUTCHours() * 60 + new Date(next).getUTCMinutes()), "09:00");
    assert.equal(new Date(next).getUTCDay(), 2); // Tuesday, the next workday after Monday evening
  }
});

test("streak qualifies at half of the expected workday breaks, rounded up", () => {
  assert.equal(streakThreshold(work), 5);
  assert.equal(streakThreshold({ ...work, interval: "off" }), 1);
});

test("daily totals roll over and streak advances only on qualifying consecutive days", () => {
  let stats = null;
  for (let i = 0; i < 4; i++) stats = updateStats(stats, "2026-11-30", 1, 5);
  assert.equal(stats.breaks, 4);
  assert.equal(stats.streak, 0);
  stats = updateStats(stats, "2026-11-30", 1, 5);
  assert.equal(stats.streak, 1);
  stats = updateStats(stats, "2026-12-01", 1, 5);
  assert.equal(stats.breaks, 1);
  assert.equal(stats.streak, 1);
  for (let i = 0; i < 4; i++) stats = updateStats(stats, "2026-12-01", 1, 5);
  assert.equal(stats.streak, 2);
});

test("a time two or more days ahead gets its weekday, a nearer one none", () => {
  const at = (day, hour, minute = 0) => Date.UTC(2026, 11, day, hour, minute);
  assert.equal(laterWeekday(at(4, 17), at(7, 9)), "MON");
  assert.equal(laterWeekday(at(5, 23, 59), at(7, 0)), "MON");
  assert.equal(laterWeekday(at(3, 17), at(4, 9)), "");
  assert.equal(laterWeekday(at(4, 10), at(4, 10, 45)), "");
});
