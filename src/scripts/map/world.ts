// The made-up campus. One unit is a bit over a metre; x runs down-right on screen, y down-left.

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  height: number;
}

export type PlaceId = "robotics" | "in-progress" | "about" | "software";

export interface Place {
  id: PlaceId;
  box: Box;
  /** Where the cart parks, always on a road. */
  stop: Point;
  /** Height of the name sign above the ground. */
  signHeight: number;
}

const square = (x: number, y: number, half: number, height: number): Box => ({
  x0: x - half,
  y0: y - half,
  x1: x + half,
  y1: y + half,
  height,
});

/** In the order the autopilot visits them: one lap with no U-turns. */
export const places: Place[] = [
  { id: "robotics", box: square(-3.4, -3.4, 1.5, 1.8), stop: { x: -3, y: 0 }, signHeight: 3.3 },
  { id: "in-progress", box: square(3.4, -3.4, 1.35, 2.3), stop: { x: 3, y: 0 }, signHeight: 4.7 },
  { id: "about", box: square(3.4, 3.5, 1.2, 1.7), stop: { x: 6, y: 3.2 }, signHeight: 2.3 },
  { id: "software", box: square(-3.3, 3.5, 1.35, 1.9), stop: { x: -3, y: 6 }, signHeight: 2.9 },
];

/** Roads run along x and y at each of these offsets. */
export const roadLines = [-6, 0, 6];
export const roadEnd = 6;
export const roadHalfWidth = 0.68;

/** The cart can leave the road but not the campus. */
export const worldLimit = 7.4;

/** Background buildings outside the loop. */
export const scenery: Box[] = [
  square(-10.6, -2.4, 1.1, 1.5),
  square(-9.4, 1.6, 0.9, 0.9),
  square(-2.2, -10.4, 1.1, 1.3),
  square(1.7, -9.6, 0.9, 0.9),
  square(10.2, -0.8, 1.0, 1.0),
  square(-0.8, 10.2, 1.0, 1.0),
];

export interface Tree extends Point {
  size: number;
}

const insideBox = (p: Point, b: Box, margin: number) =>
  p.x > b.x0 - margin && p.x < b.x1 + margin && p.y > b.y0 - margin && p.y < b.y1 + margin;

const blockTrees: Tree[] = [
  [-5, -1.2], [-1.3, -5], [-1.2, -1.3], [-5.1, -5.1],
  [1.2, -4.9], [5.1, -5], [5.1, -1.3], [1.3, -1.2],
  [1.3, 1.3], [1.3, 5], [5, 5.1], [4.9, 1.3], [2.2, 5.1],
  [-1.2, 1.3], [-1.1, 5], [-5.1, 1.3], [-5.1, 5], [-1.1, 3.1],
].map(([x, y], i) => ({ x, y, size: 0.8 + ((i * 7) % 5) * 0.09 }));

/** Trees around the edge, placed by a fixed seed so every visit looks the same. */
function outerTrees(): Tree[] {
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const trees: Tree[] = [];
  for (let i = 0; i < 900 && trees.length < 105; i++) {
    const p = { x: random() * 34 - 17, y: random() * 34 - 17 };
    const outside = Math.max(Math.abs(p.x), Math.abs(p.y)) > 7.9;
    const clear = !scenery.some((b) => insideBox(p, b, 0.7));
    const spaced = trees.every((t) => Math.hypot(t.x - p.x, t.y - p.y) > 1.15);
    if (outside && clear && spaced) trees.push({ ...p, size: 0.85 + random() * 0.6 });
  }
  return trees;
}

export const trees: Tree[] = [...blockTrees, ...outerTrees()];

export function isBlocked(p: Point, radius: number): boolean {
  return (
    Math.max(Math.abs(p.x), Math.abs(p.y)) > worldLimit ||
    places.some(({ box }) => insideBox(p, box, radius)) ||
    blockTrees.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < radius + 0.12)
  );
}

export function isOnRoad(p: Point, tolerance = roadHalfWidth): boolean {
  return roadLines.some(
    (line) =>
      (Math.abs(p.x - line) <= tolerance && Math.abs(p.y) <= roadEnd + tolerance) ||
      (Math.abs(p.y - line) <= tolerance && Math.abs(p.x) <= roadEnd + tolerance),
  );
}
