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
const POINT_INDEX = Object.create(null);
for (let i = 0; i < POINTS.length; i++) POINT_INDEX[POINTS[i]] = i * 2;
const BONE_SEGMENTS = BONES.map(([a, b]) => [
  POINT_INDEX[a],
  POINT_INDEX[b],
  a.startsWith("foot") || b.startsWith("foot") || a.startsWith("knee") || b.startsWith("knee") || a === "hip" || b === "hip"
    ? TROUSERS
    : a === "neck" || b === "neck" ? SHIRT : SKIN,
]);
const UNIT = 1000;
const LOOP_MS = 2000;
const POSE_BUFFER = new Array(POINTS.length * 2);
let eyeBreakBackdrop;

function ease(value) {
  return Math.floor((value * value * (3 * UNIT - 2 * value)) / (UNIT * UNIT));
}

function interpolate(a, b, amount) {
  return a + Math.trunc(((b - a) * amount) / UNIT);
}

function fillPose(move, elapsed, pose) {
  const frames = move.frames;
  if (!frames || frames.length === 0) return false;
  if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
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
  for (let i = 0; i < POINTS.length; i++) {
    const point = POINTS[i];
    const a = from.joints[point];
    const b = to.joints[point];
    const offset = i * 2;
    pose[offset] = interpolate(a[0], b[0], amount);
    pose[offset + 1] = interpolate(a[1], b[1], amount);
  }
  return true;
}

/** Interpolates one loop of a move without floating-point arithmetic in the frame path. */
export function poseAt(move, elapsed) {
  if (!fillPose(move, elapsed, POSE_BUFFER)) return null;
  const result = {};
  for (let i = 0; i < POINTS.length; i++) {
    const point = POINTS[i];
    const offset = i * 2;
    result[point] = [POSE_BUFFER[offset], POSE_BUFFER[offset + 1]];
  }
  return result;
}

function line(cv, x, y, endX, endY, color) {
  const dx = Math.abs(endX - x), sx = x < endX ? 1 : -1;
  const dy = -Math.abs(endY - y), sy = y < endY ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    set(cv, x, y, color);
    if (x === endX && y === endY) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

export function drawFigure(cv, move, elapsed = 0, cheer = false) {
  if (!fillPose(move, elapsed, POSE_BUFFER)) return;
  for (let i = 0; i < BONE_SEGMENTS.length; i++) {
    const [a, b, color] = BONE_SEGMENTS[i];
    line(cv, POSE_BUFFER[a], POSE_BUFFER[a + 1], POSE_BUFFER[b], POSE_BUFFER[b + 1], color);
  }
  const x = POSE_BUFFER[POINT_INDEX.head], y = POSE_BUFFER[POINT_INDEX.head + 1];
  rect(cv, x - 1, y - 1, 3, 3, SKIN);
  set(cv, x, y, "w");
  if (cheer) {
    set(cv, POSE_BUFFER[POINT_INDEX.handL] - 1, POSE_BUFFER[POINT_INDEX.handL + 1] - 1, "y");
    set(cv, POSE_BUFFER[POINT_INDEX.handR] + 1, POSE_BUFFER[POINT_INDEX.handR + 1] - 1, "y");
  }
}

export function drawEyeBreak(cv, elapsed) {
  const sky = "n", hill = "g", tree = "G", bird = "w";
  if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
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
  const height = Math.min(16, cv.h);
  const width = Math.min(16, cv.w);
  for (let y = 0; y < height; y++) {
    const source = y * 16;
    const destination = y * cv.w;
    for (let x = 0; x < width; x++) cv.px[destination + x] = eyeBreakBackdrop.px[source + x];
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
