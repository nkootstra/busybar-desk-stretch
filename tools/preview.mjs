import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PALETTE } from "../src/canvas.js";
import { frameForMove } from "../src/figure.js";
import { MOVES } from "../src/moves.js";
import { encodePng } from "./png.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCALE = 5;
const GAP = 5;
const COLUMNS = 8;
const CELL_W = 16 * SCALE;
const CELL_H = 16 * SCALE;
const width = GAP + COLUMNS * (CELL_W + GAP);
const height = GAP + MOVES.length * (CELL_H + GAP);
const image = new Uint8Array(width * height * 4);
const colors = {};
for (const key in PALETTE) colors[key] = [1, 3, 5].map((at) => parseInt(PALETTE[key].slice(at, at + 2), 16));
for (let i = 0; i < image.length; i += 4) image.set([24, 26, 30, 255], i);

for (let row = 0; row < MOVES.length; row++) {
  const move = MOVES[row];
  for (let column = 0; column < COLUMNS; column++) {
    const elapsed = Math.floor((column * 2000) / COLUMNS);
    const frame = frameForMove(move, elapsed);
    const left = GAP + column * (CELL_W + GAP);
    const top = GAP + row * (CELL_H + GAP);
    for (let y = 0; y < CELL_H; y++) {
      for (let x = 0; x < CELL_W; x++) {
        const color = colors[frame.px[Math.floor(y / SCALE) * 16 + Math.floor(x / SCALE)]];
        image.set([color[0], color[1], color[2], 255], ((top + y) * width + left + x) * 4);
      }
    }
  }
}

const out = resolve(root, "previews/moves.png");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, encodePng(width, height, image));
console.log("wrote " + out);
