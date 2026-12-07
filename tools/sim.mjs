// A pretend BUSY Bar for tests: runs the built app (dist/*.tgz) with the bar's globals replaced by fakes,
// and a clock that only moves when a test says so.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "./bundle.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const API = "http://localhost/api/";
const flush = () => new Promise((done) => setImmediate(done));

/**
 * The code of the built app as one script. The package is unpacked and its `scripts/main.js` joined with the
 * modules it imports, so the tests run what `busy-cli build` produced, not the sources.
 */
export async function builtApp() {
  const dist = join(root, "dist");
  const archive = existsSync(dist) && readdirSync(dist).find((name) => name.endsWith(".tgz"));
  if (!archive) throw new Error("no package in dist/: run `npm run build` first");
  const dir = mkdtempSync(join(tmpdir(), "desk-stretch-sim-"));
  try {
    execFileSync("tar", ["xzf", join(dist, archive), "-C", dir]);
    return await bundle(join(dir, readdirSync(dir)[0], "scripts", "main.js"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pad = (n) => String(n).padStart(2, "0");

/** An XPM2 bitmap as rows of palette characters. */
export function xpmRows(data) {
  const lines = data.split("\n");
  const [, height, colors] = lines[1].split(" ").map(Number);
  return lines.slice(2 + colors, 2 + colors + height);
}

/** The 72 by 16 front display with each bitmap drawn at its x, y; uncovered pixels stay ".". */
export function composeFront(parts) {
  const rows = Array.from({ length: 16 }, () => Array(72).fill("."));
  for (const part of Object.values(parts)) {
    xpmRows(part.data).forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const x = part.x + i;
        const y = part.y + j;
        if (x >= 0 && x < 72 && y >= 0 && y < 16) rows[y][x] = row[i];
      }
    });
  }
  return rows.map((row) => row.join(""));
}

/**
 * Starts `code` on a pretend bar.
 * @param {string} code - the app as one script, from `builtApp()`.
 * @param {object} [options]
 * @param {string} [options.date] - the bar's local date, YYYY-MM-DD.
 * @param {string} [options.time] - the bar's local time, HH:MM.
 * @param {number} [options.offsetMin] - the bar's zone, minutes east of UTC.
 * @param {object} [options.settings] - values of the app's settings.
 * @param {object} [options.store] - what localStorage holds at launch.
 * @param {number} [options.drawStatus] - HTTP status the display answers with.
 * @param {number} [options.drawMs] - how long the display takes to answer a draw.
 */
export async function launch(code, options = {}) {
  const {
    date = "2026-12-01",
    time = "09:00",
    offsetMin = 60,
    settings = {},
    store = {},
    drawStatus = 200,
    drawMs = 0,
    busySnapshot = { snapshot: { type: "NOT_STARTED", is_paused: false } },
  } = options;
  let now = Date.parse(date + "T" + time + ":00Z") - offsetMin * 60000;
  let nextTimer = 1;
  const timers = new Map();

  const bar = {
    /** The front display's bitmaps side by side, as rows of palette characters, or null. */
    front: null,
    /** The front display's bitmaps by id. */
    frontParts: {},
    /** The back display's elements by id. */
    back: {},
    sounds: [],
    lights: [],
    errors: [],
    /** How many draw requests reached the display. */
    draws: 0,
    /** The bar's time at each draw request that reached the display. */
    drawTimes: [],
    /** The element ids of each draw request that reached the display. */
    sent: [],
    /** Writes to localStorage since launch. */
    writes: 0,
    store: { ...store },
    settings: { ...settings },
    busySnapshot,
    drawStatus,
    handler: null,
    /** Whether anything still keeps the app alive. */
    get alive() {
      return bar.handler !== null || timers.size > 0;
    },
    /** Another client drew on the display and cleared it: the app's elements are gone. */
    clearDisplay() {
      bar.front = null;
      bar.frontParts = {};
      bar.back = {};
    },
    /** A line of text on the back display. */
    text(id) {
      return bar.back[id] ? bar.back[id].text : null;
    },
    /** Lets `ms` of the bar's time pass, running the timers that fall due. */
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush();
        let due = null;
        for (const [id, timer] of timers) if (timer.at <= end && (!due || timer.at < due.at)) due = { id, ...timer };
        if (!due) break;
        timers.delete(due.id);
        now = Math.max(now, due.at);
        due.run();
      }
      now = end;
      await flush();
    },
    async press(key, action = "short") {
      if (bar.handler) bar.handler({ key, action });
      await bar.advance(200);
    },
    async wheel(clicks) {
      for (let i = 0; i < Math.abs(clicks); i++) {
        const delta = clicks > 0 ? 1 : -1;
        if (bar.handler) bar.handler({ key: "encoder", action: delta > 0 ? "clockwise" : "counterclockwise", delta });
      }
      await bar.advance(200);
    },
  };

  class BarDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now);
    }
    static now() {
      return now;
    }
  }

  const reply = (status, body) =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(body == null ? "" : JSON.stringify(body)),
    });

  const fetch = (url, init = {}) => {
    const path = String(url).slice(API.length);
    const method = init.method || "GET";
    if (!String(url).startsWith(API)) return Promise.reject(new Error("no network: " + url));
    if (path === "time") {
      const local = new Date(now + offsetMin * 60000).toISOString().slice(0, 19);
      const abs = Math.abs(offsetMin);
      return reply(200, { timestamp: local + (offsetMin < 0 ? "-" : "+") + pad(Math.floor(abs / 60)) + ":" + pad(abs % 60) });
    }
    if (path === "busy/snapshot") return reply(200, bar.busySnapshot);
    if (path.startsWith("apps/settings")) return reply(200, { values: bar.settings });
    if (path === "audio/play") {
      bar.sounds.push(JSON.parse(init.body).stock_path);
      return reply(200, null);
    }
    if (path === "display/draw" && method === "POST") {
      if (bar.drawStatus !== 200) return reply(bar.drawStatus, null);
      const body = JSON.parse(init.body);
      if (!body.elements || body.elements.length === 0) return reply(400, null);
      if (body.elements.some((el) => el.type === "text" && !/^[\x20-\x7E]+$/.test(el.text))) return reply(400, null);
      bar.draws++;
      bar.drawTimes.push(now);
      bar.sent.push(body.elements.map((el) => el.id));
      let front = false;
      for (const el of body.elements) {
        if (el.display === "back") bar.back[el.id] = el;
        else {
          bar.frontParts[el.id] = el;
          front = true;
        }
      }
      if (front) bar.front = composeFront(bar.frontParts);
      if (body.led_notification_color) bar.lights.push(body.led_notification_color);
      if (!drawMs) return reply(200, null);
      return new Promise((answer) => timers.set(nextTimer++, { at: now + drawMs, run: () => answer(reply(200, null)) }));
    }
    return reply(404, null);
  };

  const localStorage = {
    getItem: (key) => (key in bar.store ? bar.store[key] : null),
    setItem: (key, value) => {
      bar.store[key] = String(value);
      bar.writes++;
    },
  };
  const listen = (type, handler) => {
    if (type !== "input") throw new TypeError("unknown event type");
    if (bar.handler) throw new TypeError("handler already attached");
    bar.handler = handler;
    return () => {
      if (bar.handler === handler) bar.handler = null;
    };
  };
  const setTimeout = (run, ms = 0) => {
    const id = nextTimer++;
    timers.set(id, { at: now + ms, run });
    return id;
  };
  const clearTimeout = (id) => void timers.delete(id);
  const console = { log() {}, warn() {}, error: (...args) => bar.errors.push(args.join(" ")) };

  new Function("localStorage", "Date", "fetch", "listen", "setTimeout", "clearTimeout", "console", code)(
    localStorage,
    BarDate,
    fetch,
    listen,
    setTimeout,
    clearTimeout,
    console,
  );
  await bar.advance(200);
  return bar;
}
