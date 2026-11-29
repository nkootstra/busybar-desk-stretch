import { PALETTE, createCanvas, disc, sprite, text, textSprite, textWidth, toXpm } from "./canvas.js";
import { drawEyeBreak, drawFigure } from "./figure.js";
import { MOVES, moveById, ROUTINES } from "./moves.js";

const FRONT_W = 72;
const FRONT_H = 16;
const INK = "w";
const DIM = "s";
const frontCanvas = createCanvas(FRONT_W, FRONT_H);
const moveLabelSprites = new Map(MOVES.map((move) => [
  move.label,
  {
    [INK]: textSprite(move.label, INK),
    K: textSprite(move.label, "K"),
  },
]));
const maxMoveDuration = Math.max(...MOVES.map((move) => move.duration));
const countdownSprites = Array.from({ length: maxMoveDuration + 1 }, (_, seconds) =>
  textSprite("0:" + String(seconds).padStart(2, "0"), "y")
);
const outsidePrefix = "SEE YOU ";
const statusSprites = {
  outside: textSprite("OFF HOURS", DIM),
  outsidePrefix: textSprite(outsidePrefix, INK),
  paused: textSprite("PAUSED", "y"),
  nudge: textSprite("STRETCH?", "y"),
  nudgePrompt: textSprite("START: 1 MIN", INK),
  snoozed: textSprite("SNOOZED", DIM),
  snoozedDuration: textSprite("10 MIN", INK),
};
const maxCachedDoneCount = 99;
const doneBreakSprites = Array.from({ length: maxCachedDoneCount + 1 }, (_, count) =>
  textSprite("NICE! " + count + " TODAY", "G")
);
const doneStreakSprites = Array.from({ length: maxCachedDoneCount + 1 }, (_, count) =>
  textSprite("STREAK " + count + "D", DIM)
);
const idleCountdownSprites = Object.create(null);
for (const minutes of [30, 45, 60, 90]) {
  idleCountdownSprites[minutes] = textSprite("NEXT IN " + minutes + "M", INK);
}
const todayDotSprites = Array.from({ length: 7 }, (_, count) => {
  const cv = createCanvas(40, 5);
  dots(cv, 2, 2, count, 6);
  return Array.from({ length: 5 }, (_, row) =>
    cv.px.slice(row * cv.w, (row + 1) * cv.w).join("").replace(/\./g, " ")
  );
});
const routineDotX = 34;
const routineDotY = 14;
const routineDotGap = 4;
const routineDotRadius = 1;
const routineDotSprites = new Map([4, 9].map((total) => {
  const w = (total - 1) * routineDotGap + routineDotRadius * 2 + 1;
  const h = routineDotRadius * 2 + 1;
  const patterns = Array.from({ length: total + 1 }, (_, count) => {
    const cv = createCanvas(w, h);
    dots(cv, routineDotRadius, routineDotRadius, count, total, "G", routineDotGap, routineDotRadius);
    return Array.from({ length: h }, (_, row) =>
      cv.px.slice(row * cv.w, (row + 1) * cv.w).join("").replace(/\./g, " ")
    );
  });
  return [total, patterns];
}));

function cachedDoneSprite(sprites, count) {
  return Number.isInteger(count) && count >= 0 && count <= maxCachedDoneCount
    ? sprites[count]
    : null;
}

function dots(cv, x, y, count, total, activeColor = "G", gap = 7, radius = 2) {
  for (let i = 0; i < total; i++) disc(cv, x + i * gap, y, radius, i < count ? activeColor : "K");
}

function figure(cv, state, now) {
  const animationNow = state.mode === "paused" && state.pausedAt !== undefined ? state.pausedAt : now;
  const move = state.mode === "done" ? moveById("reach") : moveById(state.moveId || "neck");
  if (state.mode !== "done" && move.kind === "eyes") drawEyeBreak(cv, animationNow - state.stepStartedAt);
  else drawFigure(cv, move, animationNow - state.stepStartedAt, state.mode === "done");
}

export function drawFront(state, now) {
  const cv = frontCanvas;
  cv.px.fill(".");
  if (state.mode === "routine" || state.mode === "paused" || state.mode === "done") {
    figure(cv, state, now);
    if (state.mode === "done") {
      const breaks = cachedDoneSprite(doneBreakSprites, state.stats.breaks);
      const streak = cachedDoneSprite(doneStreakSprites, state.stats.streak);
      if (breaks) sprite(cv, 18, 1, breaks);
      else text(cv, 18, 1, "NICE! " + state.stats.breaks + " TODAY", "G");
      if (streak) sprite(cv, 18, 9, streak);
      else text(cv, 18, 9, "STREAK " + state.stats.streak + "D", DIM);
    } else {
      const move = moveById(state.moveId);
      const labelColor = state.mode === "paused" ? "K" : INK;
      sprite(cv, 18, 1, moveLabelSprites.get(move.label)[labelColor]);
      if (state.mode === "paused") {
        sprite(cv, 18, 9, statusSprites.paused);
      } else {
        const elapsed = Math.max(0, now - state.stepStartedAt);
        const left = Math.max(0, Math.ceil((move.duration * 1000 - elapsed) / 1000));
        const countdown = countdownSprites[left];
        if (countdown) sprite(cv, 18, 9, countdown);
        else text(cv, 18, 9, "0:" + String(left).padStart(2, "0"), "y");
        const count = state.stepIndex + 1;
        const total = state.totalSteps;
        const patterns = routineDotSprites.get(total);
        const pattern = patterns && patterns[count];
        if (pattern) sprite(cv, routineDotX - routineDotRadius, routineDotY - routineDotRadius, pattern);
        else dots(cv, routineDotX, routineDotY, count, total, "G", routineDotGap, routineDotRadius);
      }
    }
  } else if (state.mode === "nudge") {
    drawFigure(cv, moveById("reach"), now - state.nudgeStartedAt);
    sprite(cv, 18, 1, statusSprites.nudge);
    sprite(cv, 18, 9, statusSprites.nudgePrompt);
  } else if (state.mode === "snoozed") {
    drawFigure(cv, moveById("neck"), now);
    sprite(cv, 18, 1, statusSprites.snoozed);
    sprite(cv, 18, 9, statusSprites.snoozedDuration);
  } else if (state.mode === "outside") {
    drawFigure(cv, moveById("neck"), now);
    sprite(cv, 18, 1, statusSprites.outside);
    sprite(cv, 18, 9, statusSprites.outsidePrefix);
    text(cv, 19 + textWidth(outsidePrefix), 9, String(state.workStart), INK);
  } else {
    drawFigure(cv, moveById("neck"), now);
    if (!state.nextBreakAt) {
      text(cv, 18, 1, "BREAKS OFF", DIM);
      text(cv, 18, 9, state.stats.breaks + " TODAY", INK);
    } else {
      const minutes = Math.max(0, Math.ceil((state.nextBreakAt - now) / 60000));
      const countdown = idleCountdownSprites[minutes];
      if (countdown) sprite(cv, 18, 1, countdown);
      else text(cv, 18, 1, "NEXT IN " + minutes + "M", INK);
      const breaks = state.stats.breaks;
      const dotPattern = Number.isInteger(breaks) && breaks >= 0 && breaks < todayDotSprites.length
        ? todayDotSprites[breaks]
        : null;
      if (dotPattern) sprite(cv, 18, 10, dotPattern);
      else dots(cv, 20, 12, breaks, 6);
    }
  }
  return toXpm(cv);
}

export function backElements(state, now) {
  const routineName = ROUTINES[state.routineId].name;
  const move = state.moveId ? moveById(state.moveId) : null;
  const lines = [];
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
    lines.push("Streak: " + state.stats.streak + " days");
  } else if (state.mode === "outside") {
    lines.push("Outside work hours");
    lines.push("See you at " + state.workStart);
    lines.push(state.stats.breaks + " breaks today");
    lines.push("Streak: " + state.stats.streak + " days");
  } else if (state.mode === "snoozed") {
    lines.push("Break reminder snoozed");
    lines.push("Back at " + state.nextSnoozeText);
    lines.push(state.stats.breaks + " breaks today");
    lines.push("Streak: " + state.stats.streak + " days");
  } else {
    lines.push(routineName + " routine");
    lines.push(state.stats.breaks + " breaks today");
    lines.push(state.stats.minutes + " minutes moved");
    lines.push("Streak: " + state.stats.streak + " days");
    lines.push(state.nextBreakAt ? "Next: " + state.nextBreakText : "Reminders off");
    lines.push("Wheel: pick  Start: go");
  }
  const color = "#E0E0E0FF";
  return lines.slice(0, 6).map((line, index) => ({
    id: "back-" + index,
    type: "text",
    text: line.slice(0, 23),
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
