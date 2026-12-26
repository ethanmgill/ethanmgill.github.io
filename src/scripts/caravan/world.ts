// A made-up road map for the Caravan demo, in SVG units.

export interface Point {
  x: number;
  y: number;
}

export const mapSize = { width: 800, height: 450 };

export const towns: Record<string, Point> = {
  a: { x: 70, y: 85 },
  b: { x: 250, y: 65 },
  c: { x: 425, y: 115 },
  d: { x: 640, y: 60 },
  e: { x: 735, y: 205 },
  f: { x: 600, y: 262 },
  g: { x: 420, y: 255 },
  h: { x: 235, y: 215 },
  i: { x: 80, y: 285 },
  j: { x: 205, y: 385 },
  k: { x: 425, y: 390 },
  l: { x: 655, y: 385 },
};

/** Each road joins two towns through one bend. */
const roadShapes: [string, string, number, number][] = [
  ["a", "b", 160, 45],
  ["b", "c", 340, 60],
  ["c", "d", 530, 45],
  ["d", "e", 740, 105],
  ["e", "f", 690, 265],
  ["f", "g", 510, 225],
  ["g", "c", 455, 185],
  ["g", "h", 325, 275],
  ["h", "b", 215, 140],
  ["h", "i", 150, 235],
  ["a", "i", 25, 190],
  ["i", "j", 110, 375],
  ["j", "k", 315, 345],
  ["k", "g", 390, 325],
  ["k", "l", 540, 425],
  ["l", "f", 600, 330],
  ["l", "e", 755, 330],
];

/** Towns with a campsite, where travelers can meet. */
export const campsites = ["g", "h", "j", "l"];

export interface Road {
  from: string;
  to: string;
  path: string;
  points: Point[];
}

export const roads: Road[] = roadShapes.map(([from, to, bx, by]) => {
  const a = towns[from];
  const b = towns[to];
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const u = 1 - t;
    return {
      x: u * u * a.x + 2 * u * t * bx + t * t * b.x,
      y: u * u * a.y + 2 * u * t * by + t * t * b.y,
    };
  });
  return { from, to, points, path: `M${a.x} ${a.y}Q${bx} ${by} ${b.x} ${b.y}` };
});

export interface Traveler {
  id: string;
  name: string;
  color: string;
  start: string;
  /** Whether they say yes when asked to meet. */
  agrees: boolean;
}

export const you = { color: "#c2410c", start: "i" };

export const travelers: Traveler[] = [
  { id: "mara", name: "Mara", color: "#0f766e", start: "c", agrees: true },
  { id: "theo", name: "Theo", color: "#6b3fa0", start: "l", agrees: true },
  { id: "jun", name: "Jun", color: "#a8285f", start: "d", agrees: false },
];

export const areaRadius = 64;
