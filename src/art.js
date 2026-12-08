import { PALETTE, createCanvas, disc, text, toXpm } from "./canvas.js";
import { drawEyeBreak, drawFigure, eyeBreakKey, poseKey } from "./figure.js";
import { moveById, ROUTINES } from "./moves.js";

const FRONT_W = 72;
const FRONT_H = 16;
const INK = "w";
const DIM = "s";
const BACK_LINES = 6;
export const INFO_X = 16;
const frontCanvas = createCanvas(FRONT_W, FRONT_H);
const figureCanvas = createCanvas(INFO_X, FRONT_H);
const infoCanvas = createCanvas(FRONT_W - INFO_X, FRONT_H);
const FIGURE_CACHE_SIZE = 64;
let figureCache = new Map();
let figureMove = "";
const routineDotX = 34;
const routineDotY = 14;
const routineDotGap = 4;
const routineDotRadius = 1;

function dots(cv, x, y, count, total, activeColor = "G", gap = 7, radius = 2) {
  for (let i = 0; i < total; i++) disc(cv, x + i * gap, y, radius, i < count ? activeColor : "K");
}

/** The move, the time in it and the cheer flag that the figure part shows. */
function figurePose(state, now) {
  if (state.mode === "routine" || state.mode === "paused" || state.mode === "done") {
    const animationNow = state.mode === "paused" && state.pausedAt !== undefined ? state.pausedAt : now;
    const done = state.mode === "done";
    return [done ? moveById("reach") : moveById(state.moveId || "neck"), animationNow - state.stepStartedAt, done];
  }
  if (state.mode === "nudge") return [moveById("reach"), now - state.nudgeStartedAt, false];
  return [moveById("neck"), now, false];
}

function paintFigure(cv, state, now) {
  const [move, elapsed, cheer] = figurePose(state, now);
  if (move.kind === "eyes") drawEyeBreak(cv, elapsed);
  else drawFigure(cv, move, elapsed, cheer);
}

/** The move id, then the pose or the eye-break bird position: equal keys mean equal figure pixels. */
export function figureKey(state, now) {
  const [move, elapsed, cheer] = figurePose(state, now);
  return move.id + ":" + (move.kind === "eyes" ? eyeBreakKey(elapsed) : poseKey(move, elapsed, cheer));
}

/** The info area as ["t", x, y, text, colour] and ["d", x, y, count, total, gap, radius] items, in front coordinates. */
function infoItems(state, now) {
  if (state.mode === "done") {
    const items = [["t", 18, 1, "NICE! " + state.stats.breaks + " TODAY", "G"]];
    if (state.showStreak !== false) items.push(["t", 18, 9, "STREAK " + state.stats.streak + "D", DIM]);
    return items;
  }
  if (state.mode === "paused") return [["t", 18, 1, moveById(state.moveId).label, "K"], ["t", 18, 9, "PAUSED", "y"]];
  if (state.mode === "routine") {
    const move = moveById(state.moveId);
    const elapsed = Math.max(0, now - state.stepStartedAt);
    const left = Math.max(0, Math.ceil((move.duration * 1000 - elapsed) / 1000));
    return [
      ["t", 18, 1, move.label, INK],
      ["t", 18, 9, "0:" + String(left).padStart(2, "0"), "y"],
      ["d", routineDotX, routineDotY, state.stepIndex + 1, state.totalSteps, routineDotGap, routineDotRadius],
    ];
  }
  if (state.mode === "nudge") return [["t", 18, 1, "STRETCH?", "y"], ["t", 18, 9, "START: 1 MIN", INK]];
  if (state.mode === "snoozed") return [["t", 18, 1, "SNOOZED", DIM], ["t", 18, 9, "10 MIN", INK]];
  if (state.mode === "outside") return [["t", 18, 1, "OFF HOURS", DIM], ["t", 18, 9, (state.workStartDay ? state.workStartDay + " " : "SEE YOU ") + state.workStart, INK]];
  if (!state.nextBreakAt) return [["t", 18, 1, "BREAKS OFF", DIM], ["t", 18, 9, state.stats.breaks + " TODAY", INK]];
  const left = state.nextBreakAt - now;
  const label = left > state.interval * 60000
    ? (state.nextBreakDay || "NEXT AT") + " " + state.nextBreakText
    : "NEXT IN " + Math.max(0, Math.ceil(left / 60000)) + "M";
  return [["t", 18, 1, label, INK], ["d", 20, 12, state.stats.breaks, 6, 7, 2]];
}

function paintInfo(cv, items, dx) {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item[0] === "t") text(cv, item[1] + dx, item[2], item[3], item[4]);
    else dots(cv, item[1] + dx, item[2], item[3], item[4], "G", item[5], item[6]);
  }
}

/** The 16 by 16 figure at the left of the front display; kept in RAM for the current move. */
export function drawFigurePart(state, now, key = figureKey(state, now)) {
  const move = key.slice(0, key.indexOf(":"));
  if (move !== figureMove || figureCache.size >= FIGURE_CACHE_SIZE) {
    figureCache = new Map();
    figureMove = move;
  }
  let xpm = figureCache.get(key);
  if (xpm === undefined) {
    figureCanvas.px.fill(".");
    paintFigure(figureCanvas, state, now);
    xpm = toXpm(figureCanvas);
    figureCache.set(key, xpm);
  }
  return xpm;
}

/** Equal keys mean that `drawInfoPart` draws the same pixels. */
export function infoKey(state, now) {
  return JSON.stringify(infoItems(state, now));
}

/** The text and dots right of the figure, from x = INFO_X to the end of the front display. */
export function drawInfoPart(state, now) {
  infoCanvas.px.fill(".");
  paintInfo(infoCanvas, infoItems(state, now), -INFO_X);
  return toXpm(infoCanvas);
}

/** The whole front display: the figure part and the info part side by side. */
export function drawFront(state, now) {
  frontCanvas.px.fill(".");
  paintFigure(frontCanvas, state, now);
  paintInfo(frontCanvas, infoItems(state, now), 0);
  return toXpm(frontCanvas);
}

/** "MON" as "Mon " for the back display; "" stays "". */
function backDay(day) {
  return day ? day[0] + day.slice(1).toLowerCase() + " " : "";
}

/** Equal inputs mean that `backElements` gives the same lines. */
export function backInputs(state) {
  const stats = state.stats;
  return JSON.stringify([
    state.mode, state.routineId, state.moveId, state.stepIndex, state.totalSteps,
    stats.breaks, stats.minutes, stats.streak, state.showStreak !== false,
    state.workStart, Boolean(state.nextBreakAt), state.nextBreakText, state.nextSnoozeText,
    state.nextBreakDay, state.workStartDay, state.nextSnoozeDay,
  ]);
}

export function backElements(state, now) {
  const routineName = ROUTINES[state.routineId].name;
  const move = state.moveId ? moveById(state.moveId) : null;
  const lines = [];
  const streak = state.showStreak === false ? [] : ["Streak: " + state.stats.streak + " days"];
  if (state.mode === "routine" || state.mode === "paused") {
    lines.push(routineName + " / " + (state.stepIndex + 1) + "/" + state.totalSteps);
    lines.push(move.name);
    lines.push(...wrapText(move.instruction, 23));
    if (state.mode === "paused") lines.push("Start: resume");
    else lines.push("Start: pause  OK: next");
    lines.push("Wheel: skip  Back: stop");
  } else if (state.mode === "nudge") {
    lines.push("A small reset");
    lines.push("Try " + routineName);
    lines.push("Start: begin");
    lines.push("OK: snooze 10 min");
  } else if (state.mode === "done") {
    lines.push("Nice work!");
    lines.push(state.stats.breaks + " breaks today");
    lines.push(state.stats.minutes + " minutes moved");
    lines.push(...streak);
  } else if (state.mode === "outside") {
    lines.push("Outside work hours");
    lines.push("See you " + backDay(state.workStartDay) + "at " + state.workStart);
    lines.push(state.stats.breaks + " breaks today");
    lines.push(...streak);
  } else if (state.mode === "snoozed") {
    lines.push("Break reminder snoozed");
    lines.push("Back " + backDay(state.nextSnoozeDay) + "at " + state.nextSnoozeText);
    lines.push(state.stats.breaks + " breaks today");
    lines.push(...streak);
  } else {
    lines.push(routineName + " routine");
    lines.push(state.stats.breaks + " breaks today");
    lines.push(state.stats.minutes + " minutes moved");
    lines.push(...streak);
    lines.push(state.nextBreakAt ? "Next: " + backDay(state.nextBreakDay) + state.nextBreakText : "Reminders off");
    lines.push("Wheel: pick  Start: go");
  }
  const color = "#E0E0E0FF";
  return Array.from({ length: BACK_LINES }, (_, index) => ({
    id: "back-" + index,
    type: "text",
    text: (lines[index] || " ").slice(0, 23),
    x: 4,
    y: 7 + index * 12,
    font: "small",
    color: index === 0 ? "#FFFFFFFF" : color,
    align: "top_left",
    display: "back",
  }));
}

function wrapText(value, width) {
  const words = value.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line += (line ? " " : "") + word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function canvasPaletteIsValid(xpm) {
  const rows = xpm.split("\n");
  const colors = Number(rows[1].split(" ")[2]);
  const keys = new Set(rows.slice(2, 2 + colors).map((line) => line[0]));
  return rows.slice(2 + colors).every((row) => [...row].every((key) => keys.has(key))) &&
    Object.keys(PALETTE).length <= 32;
}
