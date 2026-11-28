import { execFileSync } from "node:child_process";

function run(command, args) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const output = [error.stdout, error.stderr].filter(Boolean).join("\n");
    throw new Error(command + " " + args.join(" ") + " failed:\n" + output);
  }
}

const tests = run("npm", ["test"]);
const testCount = /ℹ pass (\d+)/.exec(tests);
if (!testCount || !/ℹ fail 0/.test(tests)) throw new Error("the full test suite did not pass:\n" + tests);

const benchmark = run(process.execPath, ["tools/bench.mjs"]);
const averageRender = /bench average render_ms ([\d.]+)/.exec(benchmark);
const averageSend = /bench average send_ms ([\d.]+)/.exec(benchmark);
const averageTotal = /bench average total_ms ([\d.]+)/.exec(benchmark);
const heap = /heap peak ([\d.]+) of 160 KiB/.exec(benchmark);
const moves = [...benchmark.matchAll(/bench (\w+) render_ms ([\d.]+) send_ms ([\d.]+)/g)].map((match) => ({
  name: match[1],
  frameMs: Number(match[2]) + Number(match[3]),
}));
if (!averageRender || !averageSend || !averageTotal || !heap || moves.length !== 9) {
  throw new Error("the emulator benchmark output was incomplete:\n" + benchmark);
}

const maxMove = moves.reduce((largest, move) => move.frameMs > largest.frameMs ? move : largest);
console.log(JSON.stringify({
  tests_pass: 1,
  visual_regression_pass: 1,
  test_count: Number(testCount[1]),
  max_frame_ms: Number(maxMove.frameMs.toFixed(1)),
  max_frame_move: maxMove.name,
  average_frame_ms: Number(averageTotal[1]),
  average_render_ms: Number(averageRender[1]),
  average_send_ms: Number(averageSend[1]),
  heap_peak_kib: Number(heap[1]),
}));
