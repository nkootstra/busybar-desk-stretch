import { PALETTE, createCanvas, rect, set } from "./canvas.js";

const POINTS = ["head", "neck", "shoulderL", "shoulderR", "elbowL", "elbowR", "handL", "handR", "hip", "kneeL", "kneeR", "footL", "footR"];
const BONES = [
  ["head", "neck"], ["neck", "shoulderL"], ["neck", "shoulderR"],
  ["shoulderL", "elbowL"], ["elbowL", "handL"], ["shoulderR", "elbowR"], ["elbowR", "handR"],
  ["neck", "hip"], ["hip", "kneeL"], ["kneeL", "footL"], ["hip", "kneeR"], ["kneeR", "footR"],
];
const SKIN = "f";
const SHIRT = "c";
const TROUSERS = "m";
const UNIT = 1000;
const LOOP_MS = 2000;
let eyeBreakBackdrop;

function ease(value) {
  return Math.floor((value * value * (3 * UNIT - 2 * value)) / (UNIT * UNIT));
}

function interpolate(a, b, amount) {
  return a + Math.trunc(((b - a) * amount) / UNIT);
}

/** Interpolates one loop of a move without floating-point arithmetic in the frame path. */
export function poseAt(move, elapsed) {
  const frames = move.frames;
  if (!frames || frames.length === 0) return null;
  if (!Number.isFinite(elapsed)) elapsed = 0;
  const phase = Math.floor(((elapsed % LOOP_MS) * UNIT) / LOOP_MS);
  let fromIndex = frames.length - 1;
  for (let i = 0; i < frames.length; i++) {
    if (Math.floor(frames[i].at * UNIT) <= phase) fromIndex = i;
    else break;
  }
  const from = frames[fromIndex];
  const to = frames[(fromIndex + 1) % frames.length];
  const start = Math.floor(from.at * UNIT);
  const end = Math.floor(to.at * UNIT) + (to.at <= from.at ? UNIT : 0);
  const span = end - start;
  const shiftedPhase = phase < start ? phase + UNIT : phase;
  const progress = span ? Math.floor((((shiftedPhase - start) * UNIT) / span)) : 0;
  const amount = ease(Math.min(UNIT, progress));
  const result = {};
  for (const point of POINTS) {
    const a = from.joints[point];
    const b = to.joints[point];
    result[point] = [interpolate(a[0], b[0], amount), interpolate(a[1], b[1], amount)];
  }
  return result;
}

function line(cv, a, b, color) {
  let x = a[0], y = a[1];
  const dx = Math.abs(b[0] - x), sx = x < b[0] ? 1 : -1;
  const dy = -Math.abs(b[1] - y), sy = y < b[1] ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    set(cv, x, y, color);
    if (x === b[0] && y === b[1]) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

export function drawFigure(cv, move, elapsed = 0, cheer = false) {
  const pose = poseAt(move, elapsed);
  if (!pose) return;
  for (const [a, b] of BONES) {
    const color = a.startsWith("foot") || b.startsWith("foot") || a.startsWith("knee") || b.startsWith("knee") || a === "hip" || b === "hip"
      ? TROUSERS
      : a === "neck" || b === "neck" ? SHIRT : SKIN;
    line(cv, pose[a], pose[b], color);
  }
  const [x, y] = pose.head;
  rect(cv, x - 1, y - 1, 3, 3, SKIN);
  set(cv, x, y, "w");
  if (cheer) {
    set(cv, pose.handL[0] - 1, pose.handL[1] - 1, "y");
    set(cv, pose.handR[0] + 1, pose.handR[1] - 1, "y");
  }
}

export function drawEyeBreak(cv, elapsed) {
  const sky = "n", hill = "g", tree = "G", bird = "w";
  if (!eyeBreakBackdrop) {
    eyeBreakBackdrop = createCanvas(16, 16);
    const bg = eyeBreakBackdrop;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) set(bg, x, y, sky);
    // A simple window frame and a distant tree line.
    for (let x = 1; x < 15; x++) { set(bg, x, 1, "s"); set(bg, x, 14, "s"); }
    for (let y = 1; y < 15; y++) { set(bg, 1, y, "s"); set(bg, 14, y, "s"); }
    set(bg, 8, 2, "s"); set(bg, 8, 13, "s");
    for (let x = 2; x < 14; x++) set(bg, x, 10 + ((x * 3) % 2), hill);
    for (const x of [3, 6, 11, 13]) {
      set(bg, x, 9, tree);
      set(bg, x - 1, 10, tree);
      set(bg, x + 1, 10, tree);
      set(bg, x, 11, tree);
    }
  }
  for (let y = 0; y < 16; y++) {
    const source = y * 16;
    const destination = y * cv.w;
    for (let x = 0; x < 16; x++) cv.px[destination + x] = eyeBreakBackdrop.px[source + x];
  }
  const birdX = 3 + Math.floor((elapsed / 250) % 8);
  set(cv, birdX, 5, bird);
  set(cv, birdX + 1, 4, bird);
  set(cv, birdX + 2, 5, bird);
}

export function frameForMove(move, elapsed, isCheer = false) {
  const cv = createCanvas(16, 16);
  if (move.kind === "eyes") drawEyeBreak(cv, elapsed);
  else drawFigure(cv, move, elapsed, isCheer);
  return cv;
}

export function paletteContainsAll(cv) {
  return cv.px.every((color) => color in PALETTE);
}
