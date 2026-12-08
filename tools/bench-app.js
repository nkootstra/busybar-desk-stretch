import manifest from "./appmeta/manifest.json";
import { INFO_X, backElements, backInputs, drawFigurePart, drawInfoPart, figureKey, infoKey } from "./art.js";
import { bitmap, draw } from "./bar.js";
import { MOVES } from "./moves.js";

const APP = manifest.id;
const FRAME_MS = 125;
const FRAME_SAMPLES = 12;
const totals = { frames: 0, frameMs: 0, renderMs: 0, sendMs: 0, maxFrameMs: 0, maxContext: "", errors: 0 };
let shownFigure = "";
let shownFigureKey = "";
let shownInfo = "";
let shownBack = "";
let shownBackInputs = "";

const scenarios = MOVES.map((move, index) => ({
  name: move.id,
  mode: "routine",
  moveId: move.id,
  routineId: "full",
  stepIndex: index,
  totalSteps: MOVES.length,
  samples: FRAME_SAMPLES,
}));
scenarios.push(
  { name: "nudge", mode: "nudge", moveId: "reach", routineId: "quick", stepIndex: 0, totalSteps: 4, samples: FRAME_SAMPLES },
  { name: "paused", mode: "paused", moveId: "neck", routineId: "quick", stepIndex: 0, totalSteps: 4, samples: 1 },
  { name: "done", mode: "done", moveId: "eyes", routineId: "quick", stepIndex: 3, totalSteps: 4, samples: 1 },
  { name: "idle", mode: "idle", moveId: "neck", routineId: "quick", stepIndex: 0, totalSteps: 4, samples: 1 },
  { name: "outside", mode: "outside", moveId: "neck", routineId: "quick", stepIndex: 0, totalSteps: 4, samples: 1 },
  { name: "snoozed", mode: "snoozed", moveId: "neck", routineId: "quick", stepIndex: 0, totalSteps: 4, samples: 1 },
);

function backKey(elements) {
  return elements.map((element) => element.id + ":" + element.text).join("|");
}

function runScenario(scenarioIndex, frameIndex, scenarioStats) {
  if (scenarioIndex >= scenarios.length) {
    console.log("bench frames " + totals.frames);
    console.log("bench frame_errors " + totals.errors);
    console.log("bench max_frame_ms " + totals.maxFrameMs.toFixed(1) + " context " + totals.maxContext);
    console.log("bench average_frame_ms " + (totals.frameMs / totals.frames).toFixed(1));
    console.log("bench average render_ms " + (totals.renderMs / totals.frames).toFixed(1));
    console.log("bench average send_ms " + (totals.sendMs / totals.frames).toFixed(1));
    return;
  }

  const scenario = scenarios[scenarioIndex];
  if (frameIndex >= scenario.samples) {
    console.log("bench scenario " + scenario.name + " frames " + scenarioStats.frames + " max_frame_ms " + scenarioStats.max.toFixed(1));
    runScenario(scenarioIndex + 1, 0, { frames: 0, max: 0 });
    return;
  }

  const started = Date.now();
  const elapsed = frameIndex * FRAME_MS;
  const state = {
    ...scenario,
    stepStartedAt: scenario.mode === "paused" ? started - 1000 : started - elapsed,
    pausedAt: scenario.mode === "paused" ? started - 1000 : 0,
    nudgeStartedAt: scenario.mode === "nudge" ? started - elapsed : 0,
    nextBreakAt: scenario.mode === "idle" ? started + 60 * 60000 : null,
    nextBreakText: "10:00",
    nextSnoozeText: "09:10",
    workStart: "09:00",
    stats: { breaks: 1, minutes: 1, streak: 0 },
  };
  const elements = [];
  const figureId = figureKey(state, started);
  if (figureId !== shownFigureKey) {
    shownFigureKey = figureId;
    const figure = drawFigurePart(state, started, figureId);
    if (figure !== shownFigure) {
      shownFigure = figure;
      elements.push(bitmap("fig", figure, 0, 0, "front"));
    }
  }
  const info = infoKey(state, started);
  if (info !== shownInfo) {
    shownInfo = info;
    elements.push(bitmap("info", drawInfoPart(state, started), INFO_X, 0, "front"));
  }
  const inputs = backInputs(state);
  if (inputs !== shownBackInputs) {
    shownBackInputs = inputs;
    const back = backElements(state, started);
    const key = backKey(back);
    if (key !== shownBack) {
      shownBack = key;
      elements.push(...back);
    }
  }
  if (elements.length === 0) elements.push(bitmap("fig", shownFigure, 0, 0, "front"));
  const renderMs = Date.now() - started;

  draw(APP, elements).then(
    (accepted) => {
      const frameMs = Date.now() - started;
      if (!accepted) totals.errors++;
      totals.frames++;
      totals.frameMs += frameMs;
      totals.renderMs += renderMs;
      totals.sendMs += frameMs - renderMs;
      scenarioStats.frames++;
      scenarioStats.max = Math.max(scenarioStats.max, frameMs);
      if (frameMs > totals.maxFrameMs) {
        totals.maxFrameMs = frameMs;
        totals.maxContext = scenario.name + "/" + frameIndex;
      }
      runScenario(scenarioIndex, frameIndex + 1, scenarioStats);
    },
    (error) => {
      totals.errors++;
      console.error("bench: " + error.message);
      runScenario(scenarioIndex, frameIndex + 1, scenarioStats);
    },
  );
}

runScenario(0, 0, { frames: 0, max: 0 });
