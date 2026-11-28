import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const work = join(root, ".bench");
const id = "io.kootstra.deskstretch.bench";
const emulator = process.env.BUSY_EMULATOR || join(homedir(), ".busy-emulator/bin/busy-emulator");
const cli = join(root, "node_modules/.bin/busy-cli");
const address = "127.0.0.1:8640";

if (!existsSync(emulator)) throw new Error("BUSY Bar Emulator CLI not found: " + emulator);
if (existsSync(work)) throw new Error("Refusing to replace existing benchmark folder: " + work);
mkdirSync(work);

try {
  cpSync(join(root, "src"), join(work, "src"), { recursive: true });
  const manifestPath = join(work, "src/appmeta/manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  writeFileSync(manifestPath, JSON.stringify({ ...manifest, id, name: "Desk Stretch bench" }));
  rmSync(join(work, "src/appmeta/settings.json"));
  cpSync(join(root, "tools/bench-app.js"), join(work, "src/main.js"));
  writeFileSync(join(work, "package.json"), JSON.stringify({
    name: "desk-stretch-bench",
    private: true,
    type: "module",
  }));

  execFileSync(cli, ["build"], { cwd: work, stdio: "inherit" });
  execFileSync(cli, ["app", "install", join(work, "dist", id + ".tgz"), "--addr", address], { stdio: "inherit" });
  execFileSync(cli, ["app", "run", id, "--addr", address], { stdio: "inherit" });

  let log = "";
  for (let waited = 0; waited < 60 && !/bench average send_ms [\d.]+/.test(log); waited++) {
    await new Promise((done) => setTimeout(done, 1000));
    log = execFileSync(emulator, ["logs", "--app", id, "--since-run", "--lines", "200"], { encoding: "utf8" });
  }
  const results = log.split("\n").filter((line) => line.includes("bench "));
  for (const line of results) console.log(line.slice(line.indexOf("bench ")));
  if (!/bench average send_ms [\d.]+/.test(log)) throw new Error("the emulator benchmark did not finish:\n" + log);
} finally {
  try {
    execFileSync(cli, ["app", "uninstall", id, "--addr", address], { stdio: "ignore" });
  } catch {}
  rmSync(work, { recursive: true, force: true });
}
