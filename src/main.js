import manifest from "./appmeta/manifest.json";
import { INFO_X, backElements, backInputs, drawFigurePart, drawInfoPart, figureKey, infoKey } from "./art.js";
import { bitmap, draw, loadBusySnapshot, loadSettings, loadTime, playSound } from "./bar.js";
import { moveById } from "./moves.js";
import {
  formatClock,
  intervalMinutes,
  laterWeekday,
  localDate,
  nextBreakAt as calculateNextBreakAt,
  nextWorkStart,
  parseClock,
  parseOffset,
  snoozeUntil as calculateSnoozeUntil,
  streakThreshold,
  updateStats,
  withinWorkHours,
} from "./schedule.js";
import { ROUTINE_IDS, ROUTINES } from "./moves.js";

const APP = manifest.id;
const FRAME_MS = 125;
const IDLE_REFRESH_MS = 60000;
const BUSY_POLL_MS = 30000;
const TIME_REFRESH_MS = 30 * 60000;
const DONE_MS = 5000;
const STORE_KEY = "stats";
const SCHEDULE_KEY = "schedule";
const NUDGE_SOUND = "shared/sounds/calendar_event_starts.snd";
const STEP_SOUND = "shared/sounds/volume_change.snd";
const DONE_SOUND = "shared/sounds/calendar_reminder_ends.snd";

let settings = {
  interval: "60",
  routine: "quick",
  work_start: "09:00",
  work_end: "17:30",
  weekends: false,
  sound: true,
  glow: true,
  streak: true,
};
let offset = 0;
let offsetAt = 0;
let nextBreak = null;
let nextSnooze = null;
let nextBusyCheck = 0;
let busyChecking = false;
let stats = { date: "", breaks: 0, minutes: 0, streak: 0, qualifiedDate: "" };
let mode = "idle";
let routineId = "quick";
let moveId = "";
let stepIndex = 0;
let totalSteps = 0;
let stepStartedAt = 0;
let pausedAt = 0;
let routineActiveMs = 0;
let routineStartedAt = 0;
let nudgeStartedAt = 0;
let lastNudgeLightAt = 0;
let doneUntil = 0;
let stopped = false;
let timer = 0;
let sending = false;
let tickRequested = false;
let shownFigure = null;
let shownFigureKey = "";
let shownInfo = "";
let shownBack = "";
let shownBackInputs = "";
let shownInfoBitmap = "";
let shownBackElements = null;
let unbind = null;
let currentWorkStart = "09:00";

function report(error) {
  console.error(APP + ": " + (error && error.message ? error.message : String(error)));
}

function readStore(key = STORE_KEY) {
  try {
    if (typeof localStorage === "undefined") return null;
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : null;
  } catch (error) {
    return null;
  }
}

function writeStore(value, key = STORE_KEY) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {}
}

function localNow(now = Date.now()) {
  return now + offset * 60000;
}

function dateText(now = Date.now()) {
  return new Date(localNow(now)).toISOString().slice(0, 10);
}

function statsForToday(now = Date.now()) {
  const saved = readStore();
  const today = dateText(now);
  if (saved && saved.date === today) {
    return {
      date: saved.date,
      breaks: Math.max(0, Number(saved.breaks) || 0),
      minutes: Math.max(0, Number(saved.minutes) || 0),
      streak: Math.max(0, Number(saved.streak) || 0),
      qualifiedDate: saved.qualifiedDate || "",
    };
  }
  return {
    date: today,
    breaks: 0,
    minutes: 0,
    streak: Math.max(0, saved && Number(saved.streak) || 0),
    qualifiedDate: saved && saved.qualifiedDate || "",
  };
}

function workStartText() {
  return formatClock(parseClock(settings.work_start, 9 * 60));
}

function nextBreakAt(now, delay) {
  const local = calculateNextBreakAt(localNow(now), settings, delay);
  return local === null ? null : local - offset * 60000;
}

function nextAllowedSnooze(now) {
  return calculateSnoozeUntil(localNow(now), settings) - offset * 60000;
}

function saveSchedule() {
  const snoozed = mode === "snoozed";
  const at = snoozed ? nextSnooze : nextBreak;
  if (at !== null) writeStore({ at, snoozed, interval: intervalMinutes(settings), day: dateText() }, SCHEDULE_KEY);
}

function restoreSchedule(now) {
  const saved = readStore(SCHEDULE_KEY);
  const interval = intervalMinutes(settings);
  if (!interval || !saved || !Number.isFinite(saved.at) || saved.interval !== interval) return false;
  if (saved.at <= now && saved.day !== dateText(now)) return false;
  if (saved.snoozed === true && saved.at > now) {
    mode = "snoozed";
    nextSnooze = Math.min(saved.at, nextAllowedSnooze(now));
    nextBreak = null;
    return true;
  }
  nextBreak = Math.min(saved.at, nextBreakAt(now, interval));
  return true;
}

function setRoutine(id) {
  routineId = id in ROUTINES ? id : "quick";
}

function currentRoutine() {
  return ROUTINES[routineId];
}

function selectedMove() {
  return currentRoutine().moves[stepIndex];
}

function startRoutine(now) {
  mode = "routine";
  stepIndex = 0;
  totalSteps = currentRoutine().moves.length;
  moveId = selectedMove();
  stepStartedAt = now;
  routineStartedAt = now;
  routineActiveMs = 0;
  pausedAt = 0;
  lastNudgeLightAt = 0;
  nextSnooze = null;
  nextBreak = null;
}

function finishRoutine(now) {
  const movedMinutes = Math.max(1, Math.round(routineActiveMs / 60000));
  const today = dateText(now);
  stats = updateStats(readStore(), today, movedMinutes, streakThreshold(settings));
  writeStore(stats);
  mode = "done";
  doneUntil = now + DONE_MS;
  nextBreak = nextBreakAt(now, intervalMinutes(settings));
  nextSnooze = null;
  saveSchedule();
  lastNudgeLightAt = 0;
  if (settings.sound) playSound(APP, DONE_SOUND).catch(report);
}

function advanceRoutine(now, automatic, direction = 1) {
  const move = moveById(moveId);
  const elapsed = Math.max(0, now - stepStartedAt);
  routineActiveMs += automatic ? move.duration * 1000 : Math.min(move.duration * 1000, elapsed);
  if (automatic && stepIndex + 1 >= totalSteps || !automatic && direction > 0 && stepIndex + 1 >= totalSteps) {
    finishRoutine(now);
    return;
  }
  const previousIndex = stepIndex;
  stepIndex = direction < 0 ? Math.max(0, stepIndex - 1) : stepIndex + 1;
  moveId = selectedMove();
  stepStartedAt = automatic ? stepStartedAt + move.duration * 1000 : now;
  if (settings.sound && previousIndex !== stepIndex) playSound(APP, STEP_SOUND).catch(report);
}

function cancelRoutine(now) {
  mode = withinWorkHours(localDate(localNow(now)), settings) ? "idle" : "outside";
  routineActiveMs = 0;
  nextBreak = nextBreakAt(now, intervalMinutes(settings));
  nextSnooze = null;
  saveSchedule();
}

function enterNudge(now) {
  mode = "nudge";
  nudgeStartedAt = now;
  lastNudgeLightAt = 0;
  nextBreak = null;
  nextSnooze = null;
  if (settings.sound) playSound(APP, NUDGE_SOUND).catch(report);
}

function timerIsRunning(answer) {
  const snapshot = answer && answer.snapshot;
  if (!snapshot || snapshot.is_paused === true) return false;
  return snapshot.type === "INFINITE" || snapshot.type === "SIMPLE" || snapshot.type === "INTERVAL";
}

function checkBusyTimer(now) {
  if (busyChecking || stopped) return;
  busyChecking = true;
  nextBusyCheck = now + BUSY_POLL_MS;
  loadBusySnapshot().then(
    (answer) => {
      busyChecking = false;
      if (stopped || mode !== "idle" && mode !== "outside" && mode !== "snoozed") return;
      if (timerIsRunning(answer)) {
        if (mode === "snoozed") nextSnooze = Date.now() + BUSY_POLL_MS;
        nextBusyCheck = Date.now() + BUSY_POLL_MS;
      } else {
        enterNudge(Date.now());
      }
      requestTick();
    },
    (error) => {
      busyChecking = false;
      report(error);
      if (!stopped && (mode === "idle" || mode === "outside" || mode === "snoozed")) {
        enterNudge(Date.now());
        requestTick();
      }
    },
  );
}

function refreshWorkState(now) {
  const local = localDate(localNow(now));
  const working = withinWorkHours(local, settings);
  currentWorkStart = working ? workStartText() : formatClock(nextWorkStart(localNow(now), settings) % 86400000 / 60000);
  if (mode === "idle" || mode === "outside") {
    if (!working) mode = "outside";
    else if (mode === "outside") {
      mode = "idle";
      if (!nextBreak && intervalMinutes(settings)) nextBreak = nextBreakAt(now, intervalMinutes(settings));
    }
  }
  if (mode === "snoozed" && nextSnooze !== null && now >= nextSnooze) {
    if (working) checkBusyTimer(now);
    else {
      nextSnooze = nextAllowedSnooze(now);
    }
  } else if ((mode === "idle" || mode === "outside") && nextBreak !== null && now >= nextBreak) {
    if (working) {
      if (!nextBusyCheck || now >= nextBusyCheck) checkBusyTimer(now);
    } else {
      nextBreak = nextBreakAt(now, intervalMinutes(settings));
    }
  }
}

function backState(now) {
  const nextLocal = nextBreak === null ? null : localDate(nextBreak + offset * 60000);
  const nextBreakText = nextLocal
    ? formatClock(nextLocal.getUTCHours() * 60 + nextLocal.getUTCMinutes())
    : "";
  const snoozeLocal = nextSnooze === null ? null : localDate(nextSnooze + offset * 60000);
  const nextSnoozeText = snoozeLocal
    ? formatClock(snoozeLocal.getUTCHours() * 60 + snoozeLocal.getUTCMinutes())
    : "";
  return {
    mode,
    routineId,
    moveId,
    stepIndex,
    totalSteps,
    stepStartedAt,
    pausedAt,
    stats,
    showStreak: settings.streak,
    workStart: currentWorkStart,
    workStartDay: mode === "outside" ? laterWeekday(localNow(now), nextWorkStart(localNow(now), settings)) : "",
    interval: intervalMinutes(settings),
    nextBreakAt: nextBreak,
    nextBreakText,
    nextBreakDay: nextLocal ? laterWeekday(localNow(now), nextLocal.getTime()) : "",
    nextSnoozeText,
    nextSnoozeDay: snoozeLocal ? laterWeekday(localNow(now), snoozeLocal.getTime()) : "",
    now,
  };
}

function backKey(elements) {
  return elements.map((element) => element.id + ":" + element.text).join("|");
}

function makeFrame(now) {
  const state = backState(now);
  let figureChanged = false;
  let infoChanged = false;
  let backChanged = false;
  const figureId = figureKey(state, now);
  if (figureId !== shownFigureKey) {
    shownFigureKey = figureId;
    const figure = drawFigurePart(state, now, figureId);
    if (figure !== shownFigure) {
      shownFigure = figure;
      figureChanged = true;
    }
  }
  const info = infoKey(state, now);
  if (info !== shownInfo) {
    shownInfo = info;
    shownInfoBitmap = drawInfoPart(state, now);
    infoChanged = true;
  }
  const inputs = backInputs(state);
  if (inputs !== shownBackInputs) {
    shownBackInputs = inputs;
    const back = backElements(state, now);
    const key = backKey(back);
    if (key !== shownBack) {
      shownBack = key;
      shownBackElements = back;
      backChanged = true;
    }
  }
  let light = null;
  if (mode === "nudge" && settings.glow && (!lastNudgeLightAt || now - lastNudgeLightAt >= BUSY_POLL_MS)) {
    light = "#78DFA0FF";
    lastNudgeLightAt = now;
  } else if (mode === "done" && !lastNudgeLightAt) {
    light = "#FFC830FF";
    lastNudgeLightAt = now;
  }
  // Another client can draw over and clear these elements, so a quiet-screen change sends them all.
  const quiet = mode !== "routine" && mode !== "nudge";
  const whole = light !== null || (quiet && (figureChanged || infoChanged || backChanged));
  const elements = [];
  if (shownFigure && (figureChanged || whole)) elements.push(bitmap("fig", shownFigure, 0, 0, "front"));
  if (shownInfoBitmap && (infoChanged || whole)) elements.push(bitmap("info", shownInfoBitmap, INFO_X, 0, "front"));
  if (shownBackElements && (backChanged || whole)) for (const element of shownBackElements) elements.push(element);
  return { elements, light };
}

function sendFrame(elements, light) {
  return draw(APP, elements, light).then(
    (accepted) => {
      if (!accepted) shownFigure = shownFigureKey = shownInfo = shownBack = shownBackInputs = "";
    },
    (error) => {
      shownFigure = shownFigureKey = shownInfo = shownBack = shownBackInputs = "";
      report(error);
    },
  );
}

function updateTimeOffset(now) {
  if (now - offsetAt < TIME_REFRESH_MS) return;
  offsetAt = now;
  loadTime().then((timestamp) => {
    offset = parseOffset(timestamp);
  }).catch(report);
}

function wakeDelay(now, started) {
  if (mode === "routine" || mode === "nudge") return Math.max(1, started + FRAME_MS - now);
  if (mode === "done") return Math.max(1, Math.min(IDLE_REFRESH_MS, doneUntil - now));
  let target = now + IDLE_REFRESH_MS;
  if (mode === "snoozed" && nextSnooze !== null) target = Math.min(target, nextSnooze);
  if ((mode === "idle" || mode === "outside") && nextBreak !== null) target = Math.min(target, nextBreak);
  if ((mode === "idle" || mode === "outside") && nextBreak !== null && now >= nextBreak && nextBusyCheck > now) {
    target = Math.max(now + 1, nextBusyCheck);
  }
  if (mode === "snoozed" && nextSnooze !== null) target = Math.min(target, nextSnooze);
  if ((mode === "idle" || mode === "outside") && busyChecking) target = Math.min(target, nextBusyCheck);
  if (mode === "outside") {
    const workStart = nextWorkStart(localNow(now), settings) - offset * 60000;
    target = Math.min(target, workStart);
  }
  return Math.max(1, target - now);
}

function tick() {
  timer = 0;
  if (stopped) return;
  const started = Date.now();
  updateTimeOffset(started);
  if (stats.date !== dateText(started)) stats = statsForToday(started);
  if (mode === "routine" && started - stepStartedAt >= moveById(moveId).duration * 1000) {
    while (mode === "routine" && started - stepStartedAt >= moveById(moveId).duration * 1000) {
      advanceRoutine(stepStartedAt + moveById(moveId).duration * 1000, true);
    }
  }
  if (mode === "done" && started >= doneUntil) {
    mode = withinWorkHours(localDate(localNow(started)), settings) ? "idle" : "outside";
  }
  refreshWorkState(started);

  let pending = null;
  if (!sending) {
    const frame = makeFrame(started);
    if (frame.elements.length || frame.light) {
      sending = true;
      pending = sendFrame(frame.elements, frame.light).then(() => {
        sending = false;
      });
    }
  }
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(tick, wakeDelay(Date.now(), started));
  };
  if (pending) pending.then(() => {
    if (tickRequested) {
      tickRequested = false;
      requestTick();
    } else {
      schedule();
    }
  });
  else schedule();
}

function requestTick() {
  if (stopped) return;
  if (sending) {
    tickRequested = true;
    return;
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(tick, 0);
}

function cycleRoutine(delta) {
  const index = ROUTINE_IDS.indexOf(routineId);
  setRoutine(ROUTINE_IDS[(index + delta + ROUTINE_IDS.length) % ROUTINE_IDS.length]);
}

function pauseRoutine(now) {
  mode = "paused";
  pausedAt = now;
}

function resumeRoutine(now) {
  stepStartedAt += now - pausedAt;
  pausedAt = 0;
  mode = "routine";
}

function onInput(event) {
  if (stopped) return;
  const now = Date.now();
  if (event.key === "encoder") {
    if (mode === "routine") {
      advanceRoutine(now, false, event.delta);
    } else if (mode === "idle" || mode === "outside") {
      cycleRoutine(event.delta);
    }
    requestTick();
    return;
  }
  if (event.action !== "short") return;
  if (event.key === "start") {
    if (mode === "routine") pauseRoutine(now);
    else if (mode === "paused") resumeRoutine(now);
    else startRoutine(now);
  } else if (event.key === "ok") {
    if (mode === "nudge") {
      mode = "snoozed";
      nextSnooze = nextAllowedSnooze(now);
      nextBreak = null;
      saveSchedule();
    } else if (mode === "routine") {
      advanceRoutine(now, false, 1);
    }
  } else if (event.key === "back") {
    if (mode === "routine" || mode === "paused") cancelRoutine(now);
    else quit();
  }
  requestTick();
}

function quit() {
  stopped = true;
  if (timer) clearTimeout(timer);
  setTimeout(() => unbind && unbind(), 0);
}

function loadOffset() {
  return loadTime().then(parseOffset, (error) => {
    report(error);
    return 0;
  });
}

function normalizeSettings(values) {
  const next = { ...settings, ...values };
  next.interval = ["30", "45", "60", "90", "off"].includes(String(next.interval)) ? String(next.interval) : "60";
  next.routine = next.routine in ROUTINES ? next.routine : "quick";
  next.work_start = typeof next.work_start === "string" ? next.work_start : "09:00";
  next.work_end = typeof next.work_end === "string" ? next.work_end : "17:30";
  if (parseClock(next.work_start, 9 * 60) >= parseClock(next.work_end, 17 * 60 + 30)) {
    next.work_start = "09:00";
    next.work_end = "17:30";
  }
  next.weekends = next.weekends === true;
  next.sound = next.sound !== false;
  next.glow = next.glow !== false;
  next.streak = next.streak !== false;
  return next;
}

function main() {
  unbind = listen("input", onInput);
  Promise.all([
    loadSettings(APP).catch((error) => { report(error); return {}; }),
    loadOffset(),
  ]).then(([values, loadedOffset]) => {
    settings = normalizeSettings(values);
    setRoutine(settings.routine);
    offset = loadedOffset;
    offsetAt = Date.now();
    stats = statsForToday();
    const now = Date.now();
    mode = withinWorkHours(localDate(localNow(now)), settings) ? "idle" : "outside";
    nextSnooze = null;
    if (!restoreSchedule(now)) {
      nextBreak = nextBreakAt(now, intervalMinutes(settings));
      saveSchedule();
    }
    currentWorkStart = mode === "outside" ? formatClock(parseClock(settings.work_start, 9 * 60)) : workStartText();
    tick();
  }).catch(report);
}

main();
