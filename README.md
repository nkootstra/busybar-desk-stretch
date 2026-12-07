# Desk Stretch for BUSY Bar

Desk Stretch offers short, guided, equipment-free mobility breaks for people who sit at a desk. The front display shows a small
animated pixel person, the current move and its countdown. The back display gives a plain-language instruction.
Press **Start** any time to try a routine immediately.

![Desk Stretch running on BUSY Bar Emulator](screenshots/desk-stretch-demo.gif)

The app works offline. It reads the BUSY Bar's local clock and checks its local BUSY timer so a reminder can wait
until a focus session ends. Break history and the next reminder time are stored on the bar, so leaving the app does not restart the countdown.

## Controls

| Control | When idle | During a routine | When a reminder is due |
|---|---|---|---|
| Start | Begin the selected routine | Pause or resume | Begin the routine |
| Wheel | Choose a routine | Skip forward or back one move | — |
| OK | — | Next move | Snooze for 10 minutes |
| Back | Leave the app | Stop without counting the break | Leave the app |

Routines are **Quick** (neck, shoulders, reach and eyes), **Wrists & hands**, **Full reset**, and **Eyes only**.
Settings control the reminder interval, routine, work hours, weekends, sound, LED glow and whether the streak is shown.
A hidden streak still counts, so it shows the right number when it is turned back on.
The app reads settings at launch, so restart it after changing them.

## Building and trying it

Node 22 or later.

```sh
npm ci
npm test
npm run build
```

With BUSY Bar Emulator installed, run the app on its emulated bar:

```sh
~/.busy-emulator/bin/busy-emulator dev . --once
~/.busy-emulator/bin/busy-emulator screenshot --out screenshots/front-1.png
~/.busy-emulator/bin/busy-emulator screenshot --back --out screenshots/back-1.png
```

Other useful tools:

```sh
npm run sim       # build previews/desk-stretch-simulator.html
npm run preview   # write a PNG strip for every move
npm run pose      # build previews/pose-editor.html
npm run bench     # measure display-frame time on BUSY Bar Emulator
```

`npm test` exercises the built app against a pretend BUSY Bar and checks the schedule, moves and display frames.
The emulator runs the actual app using the bar's firmware and resource limits.
On BUSY Bar Emulator 0.1.0-beta.8 with firmware 1.5.1, a bench run sampled 125 frames: the average was 67.7 ms
and the slowest was 132 ms on the first frame of the wrist move. Heap peak was 59.0 KiB of 160 KiB.

## Safety

Move gently and stop if anything hurts. Desk Stretch is not medical advice.

## License

[MIT](LICENSE)
