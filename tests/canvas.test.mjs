import assert from "node:assert/strict";
import { test } from "node:test";
import { FONT, createCanvas, rect, set, text } from "../src/canvas.js";

test("text() matches set() for each glyph pixel, also at the canvas edges", () => {
  const all = Object.keys(FONT).join("") + "~";
  const pieces = ["~A"];
  for (let i = 0; i < all.length; i += 10) pieces.push(all.slice(i, i + 10));
  for (const piece of pieces) {
    for (const [x, y] of [[18, 1], [-3, -2], [60, 12]]) {
      const direct = createCanvas(72, 16);
      const reference = createCanvas(72, 16);
      text(direct, x, y, piece, "w");
      let cx = x;
      for (const ch of piece) {
        const glyph = FONT[ch] || FONT["?"];
        glyph.forEach((row, j) => [...row].forEach((cell, i) => { if (cell === "#") set(reference, cx + i, y + j, "w"); }));
        cx += glyph[0].length + 1;
      }
      assert.deepEqual(direct.px, reference.px, piece + " at " + x + "," + y);
    }
  }
});

test("text() with a colour per letter matches one text() call per letter", () => {
  const colors = ["w", "y", "G"];
  const direct = createCanvas(72, 16);
  const perLetter = createCanvas(72, 16);
  const end = text(direct, 2, 3, "AB1", (n) => colors[n]);
  let x = 2;
  for (const [n, ch] of [..."AB1"].entries()) x = text(perLetter, x, 3, ch, colors[n]);
  assert.equal(end, x);
  assert.deepEqual(direct.px, perLetter.px);
});

test("text() at scale 2 fills a 2 by 2 block for each glyph pixel", () => {
  const scaled = createCanvas(72, 16);
  const blocks = createCanvas(72, 16);
  text(scaled, 1, 1, "A", "w", 2);
  FONT.A.forEach((row, j) => [...row].forEach((cell, i) => {
    if (cell === "#") rect(blocks, 1 + i * 2, 1 + j * 2, 2, 2, "w");
  }));
  assert.deepEqual(scaled.px, blocks.px);
});
