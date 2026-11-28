const base = {
  head: [8, 2], neck: [8, 5], shoulderL: [5, 6], shoulderR: [11, 6],
  elbowL: [4, 8], elbowR: [12, 8], handL: [3, 10], handR: [13, 10],
  hip: [8, 9], kneeL: [6, 12], kneeR: [10, 12], footL: [5, 15], footR: [11, 15],
};

const pose = (changes) => ({ ...base, ...changes });
const frame = (at, changes) => ({ at, joints: pose(changes) });

export const MOVES = [
  {
    id: "neck",
    name: "Neck tilt",
    label: "NECK TILT",
    instruction: "Tilt your ear to one shoulder, then switch.",
    duration: 20,
    frames: [
      frame(0, {}),
      frame(0.5, { head: [6, 3], neck: [8, 5] }),
      frame(1, {}),
      frame(1.5, { head: [10, 3], neck: [8, 5] }),
    ],
  },
  {
    id: "shrug",
    name: "Shoulder shrug",
    label: "SHOULDER",
    instruction: "Lift shoulders gently. Hold, then release.",
    duration: 15,
    frames: [
      frame(0, {}),
      frame(0.5, { shoulderL: [5, 4], shoulderR: [11, 4], elbowL: [4, 7], elbowR: [12, 7] }),
      frame(1, {}),
    ],
  },
  {
    id: "reach",
    name: "Reach up",
    label: "REACH UP",
    instruction: "Reach both arms up. Stay relaxed.",
    duration: 15,
    frames: [
      frame(0, {}),
      frame(0.5, {
        elbowL: [4, 4], elbowR: [12, 4], handL: [5, 0], handR: [11, 0],
        shoulderL: [5, 6], shoulderR: [11, 6],
      }),
      frame(1, {}),
    ],
  },
  {
    id: "side",
    name: "Side bend",
    label: "SIDE BEND",
    instruction: "Reach over and lean gently. Repeat sides.",
    duration: 20,
    frames: [
      frame(0, {}),
      frame(0.5, { head: [6, 3], neck: [7, 5], hip: [8, 9], elbowL: [5, 3], handL: [4, 1], elbowR: [12, 8] }),
      frame(1, {}),
      frame(1.5, { head: [10, 3], neck: [9, 5], hip: [8, 9], elbowR: [11, 3], handR: [12, 1], elbowL: [4, 8] }),
    ],
  },
  {
    id: "wrists",
    name: "Wrist circles",
    label: "WRIST CIRCLES",
    instruction: "Circle wrists slowly, then reverse direction.",
    duration: 15,
    frames: [
      frame(0, { elbowL: [6, 8], elbowR: [10, 8], handL: [7, 8], handR: [9, 8] }),
      frame(0.5, { elbowL: [6, 8], elbowR: [10, 8], handL: [8, 7], handR: [8, 7] }),
      frame(1, { elbowL: [6, 8], elbowR: [10, 8], handL: [9, 8], handR: [7, 8] }),
      frame(1.5, { elbowL: [6, 8], elbowR: [10, 8], handL: [8, 9], handR: [8, 9] }),
    ],
  },
  {
    id: "chest",
    name: "Chest opener",
    label: "CHEST OPEN",
    instruction: "Open arms gently. Lift your chest.",
    duration: 15,
    frames: [
      frame(0, {}),
      frame(0.5, { elbowL: [2, 6], elbowR: [14, 6], handL: [0, 5], handR: [15, 5], neck: [8, 4] }),
      frame(1, {}),
    ],
  },
  {
    id: "twist",
    name: "Seated twist",
    label: "SEATED TWIST",
    instruction: "Turn shoulders gently, then switch sides.",
    duration: 20,
    frames: [
      frame(0, {}),
      frame(0.5, { head: [9, 2], shoulderL: [7, 6], shoulderR: [10, 6], elbowL: [9, 8], elbowR: [6, 8], handL: [10, 9], handR: [5, 9] }),
      frame(1, {}),
      frame(1.5, { head: [7, 2], shoulderL: [6, 6], shoulderR: [9, 6], elbowL: [10, 8], elbowR: [7, 8], handL: [11, 9], handR: [6, 9] }),
    ],
  },
  {
    id: "eyes",
    name: "Eye break 20-20-20",
    label: "LOOK FAR",
    instruction: "Look far away for a few moments.",
    duration: 20,
    kind: "eyes",
    frames: [],
  },
  {
    id: "march",
    name: "Stand & march",
    label: "MARCH",
    instruction: "Stand tall and march gently in place.",
    duration: 30,
    frames: [
      frame(0, {}),
      frame(0.5, { kneeL: [5, 10], footL: [4, 8], kneeR: [10, 12], footR: [11, 15] }),
      frame(1, {}),
      frame(1.5, { kneeL: [6, 12], footL: [5, 15], kneeR: [11, 10], footR: [12, 8] }),
    ],
  },
];

export const ROUTINES = {
  quick: { name: "Quick", moves: ["neck", "shrug", "reach", "eyes"] },
  wrists: { name: "Wrists & hands", moves: ["wrists", "chest", "shrug", "eyes"] },
  full: { name: "Full reset", moves: MOVES.map((move) => move.id) },
  eyes: { name: "Eyes only", moves: ["eyes"] },
};

export const ROUTINE_IDS = Object.keys(ROUTINES);

export function moveById(id) {
  return MOVES.find((move) => move.id === id) || MOVES[0];
}
