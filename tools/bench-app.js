import manifest from "./appmeta/manifest.json";
import { bitmap, draw } from "./bar.js";
import { drawFront } from "./art.js";
import { MOVES } from "./moves.js";

const APP = manifest.id;
const SAMPLES = 12;
const FRAME_MS = 125;
const totals = { render: 0, send: 0, moves: 0 };

function run(moveIndex) {
  if (moveIndex >= MOVES.length) {
    console.log("bench average render_ms " + (totals.render / totals.moves).toFixed(1));
    console.log("bench average send_ms " + (totals.send / totals.moves).toFixed(1));
    console.log("bench average total_ms " + ((totals.render + totals.send) / totals.moves).toFixed(1));
    return;
  }
  const move = MOVES[moveIndex];
  const now = Date.now();
  let xpm = "";
  const renderStarted = Date.now();
  for (let frame = 0; frame < SAMPLES; frame++) {
    xpm = drawFront({
      mode: "routine",
      routineId: "full",
      moveId: move.id,
      stepIndex: moveIndex,
      totalSteps: MOVES.length,
      stepStartedAt: now - frame * FRAME_MS,
      stats: { breaks: 0, minutes: 0, streak: 0 },
    }, now);
  }
  const renderMs = Date.now() - renderStarted;
  const sendStarted = Date.now();
  draw(APP, [bitmap("front", xpm, 0, 0, "front")]).then(
    () => {
      const sendMs = Date.now() - sendStarted;
      totals.render += renderMs / SAMPLES;
      totals.send += sendMs;
      totals.moves++;
      console.log("bench " + move.id + " render_ms " + (renderMs / SAMPLES).toFixed(1) + " send_ms " + sendMs);
      run(moveIndex + 1);
    },
    (error) => {
      console.error("bench: " + error.message);
      run(moveIndex + 1);
    },
  );
}

run(0);
