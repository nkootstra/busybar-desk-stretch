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
const frameCount = /bench frames (\d+)/.exec(benchmark);
const frameErrors = /bench frame_errors (\d+)/.exec(benchmark);
const maxFrame = /bench max_frame_ms ([\d.]+) context ([\w/-]+)/.exec(benchmark);
const averageFrame = /bench average_frame_ms ([\d.]+)/.exec(benchmark);
const averageRender = /bench average render_ms ([\d.]+)/.exec(benchmark);
const averageSend = /bench average send_ms ([\d.]+)/.exec(benchmark);
const heap = /heap peak ([\d.]+) of 160 KiB/.exec(benchmark);
if (!frameCount || !frameErrors || !maxFrame || !averageFrame || !averageRender || !averageSend || !heap) {
  throw new Error("the emulator benchmark output was incomplete:\n" + benchmark);
}

console.log(JSON.stringify({
  tests_pass: 1,
  visual_regression_pass: 1,
  test_count: Number(testCount[1]),
  frame_samples: Number(frameCount[1]),
  frame_errors: Number(frameErrors[1]),
  max_frame_ms: Number(maxFrame[1]),
  max_frame_context: maxFrame[2],
  average_frame_ms: Number(averageFrame[1]),
  average_render_ms: Number(averageRender[1]),
  average_send_ms: Number(averageSend[1]),
  heap_peak_kib: Number(heap[1]),
}));
