import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MOVES } from "../src/moves.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const template = readFileSync(resolve(root, "tools/pose-editor.html"), "utf8");
const marker = "/*MOVES_DATA*/ []";
if (!template.includes(marker)) throw new Error("tools/pose-editor.html has no " + marker);
const out = resolve(root, "previews/pose-editor.html");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, template.replace(marker, () => JSON.stringify(MOVES)));
console.log("wrote " + out);
