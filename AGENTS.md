# Desk Stretch app instructions

This is a separate JavaScript app for BUSY Bar. Keep it separate from the catalog repository. Do not add a public
remote, publish the repository, or submit a catalog manifest until the user explicitly approves that the app works.

## Runtime and API

- The app runs as one script in the firmware's embedded JavaScript runtime, not Node or a browser.
- Keep `src/main.js` as the entry point; it must not export anything.
- `listen("input", ...)` and pending timers keep the app alive. Back must clear timers and release the listener.
- Use short button actions. Keep API requests infrequent, one display request in flight, and redraw only changed elements.
- The front is two XPM2 bitmaps: the 16×16 figure at x 0 and the 56×16 info area at x 16; the back is 160×80 grey. Keep app frames inside the palette in `src/canvas.js`.
- Time comes from `GET /api/time`; the BUSY timer snapshot is `GET /api/busy/snapshot`. Do not mutate timer state.
- Use only local BUSY Bar APIs. No internet requests or extra hardware.
- Write `localStorage` only when a routine completes or the reminder schedule changes.

## Layout

- `src/schedule.js`: pure workday, reminder, snooze and streak rules.
- `src/moves.js`: routines, instructions, durations and keyframes.
- `src/figure.js`: pose interpolation and 16×16 pixel drawing.
- `src/art.js`: front and back display composition.
- `src/bar.js`: BUSY Bar HTTP API calls.
- `src/main.js`: app lifecycle, scheduling and input.
- `tools/sim.mjs`: deterministic pretend bar for tests.
- `tools/bench.mjs`: measure full display-frame time on the emulator.
- `tools/measure-frame.mjs`: full tests and emulator metrics as JSON.
- `tools/pose-editor.html`: drag joints and copy pose JSON.

## Verification

- Run `npm test` after app changes. It builds the package before running tests.
- Use BUSY Bar Emulator for app installation, runtime, firmware and screenshot checks.
- Run `busy-emulator check` before catalog submission. A missing public source remote is expected until the user approves publication.
- Be explicit about checks that require a physical BUSY Bar; emulator evidence is not device evidence.
- Keep all code, comments, docs and catalog text in English.
