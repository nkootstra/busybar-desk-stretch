import assert from "node:assert/strict";
import { test } from "node:test";
import {
  intervalMinutes,
  localDate,
  nextBreakAt,
  nextWorkStart,
  parseClock,
  parseOffset,
  snoozeUntil,
  streakThreshold,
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
