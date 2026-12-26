import { roadEnd, roadLines, type Point } from "./world.ts";

const STEP = 0.08;
const CORNER = 0.95;
/** Extra cost for setting off backwards, so short detours beat a U-turn. */
const U_TURN_COST = 5;

const clamp = (v: number) => Math.max(-roadEnd, Math.min(roadEnd, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function nearestRoadPoint(p: Point): Point {
  const candidates = roadLines.flatMap((line) => [
    { x: line, y: clamp(p.y) },
    { x: clamp(p.x), y: line },
  ]);
  return candidates.reduce((best, c) => (distance(c, p) < distance(best, p) ? c : best));
}

/** Shortest way along the roads, as corner points. */
function roadCorners(start: Point, end: Point, heading: number): Point[] {
  const nodes = [start, end, ...roadLines.flatMap((x) => roadLines.map((y) => ({ x, y })))];
  const neighbours = nodes.map(() => new Set<number>());
  for (const axis of ["x", "y"] as const) {
    const along = axis === "x" ? "y" : "x";
    for (const line of roadLines) {
      const onLine = nodes
        .map((node, i) => ({ node, i }))
        .filter(({ node }) => Math.abs(node[axis] - line) < 1e-6)
        .sort((a, b) => a.node[along] - b.node[along]);
      for (let k = 1; k < onLine.length; k++) {
        neighbours[onLine[k].i].add(onLine[k - 1].i);
        neighbours[onLine[k - 1].i].add(onLine[k].i);
      }
    }
  }

  // Dijkstra; the graph has 11 nodes, so a linear scan is enough.
  const cost = nodes.map((_, i) => (i === 0 ? 0 : Infinity));
  const previous = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  while (open.size) {
    const i = [...open].reduce((a, b) => (cost[b] < cost[a] ? b : a));
    open.delete(i);
    if (i === 1) break;
    for (const j of neighbours[i]) {
      const a = nodes[i];
      const b = nodes[j];
      const backwards =
        i === 0 && (b.x - a.x) * Math.cos(heading) + (b.y - a.y) * Math.sin(heading) < -0.01;
      const next = cost[i] + distance(a, b) + (backwards ? U_TURN_COST : 0);
      if (next < cost[j]) {
        cost[j] = next;
        previous[j] = i;
      }
    }
  }

  const path: Point[] = [];
  for (let i = 1; i !== -1; i = previous[i]) path.unshift(nodes[i]);
  return path;
}

/** Rounds the corners and returns evenly spaced points. */
function smooth(corners: Point[]): Point[] {
  const shape: Point[] = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
    const ab = distance(a, b);
    const bc = distance(b, c);
    const r = Math.min(CORNER, ab / 2, bc / 2);
    const from = { x: b.x + ((a.x - b.x) * r) / ab, y: b.y + ((a.y - b.y) * r) / ab };
    const to = { x: b.x + ((c.x - b.x) * r) / bc, y: b.y + ((c.y - b.y) * r) / bc };
    for (let t = 0; t <= 1.0001; t += 0.125) {
      const u = 1 - t;
      shape.push({
        x: u * u * from.x + 2 * u * t * b.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * b.y + t * t * to.y,
      });
    }
  }
  shape.push(corners[corners.length - 1]);

  const points: Point[] = [shape[0]];
  let carried = 0;
  for (let i = 1; i < shape.length; i++) {
    const a = shape[i - 1];
    const b = shape[i];
    const length = distance(a, b);
    let at = STEP - carried;
    for (; at <= length; at += STEP) {
      points.push({ x: a.x + ((b.x - a.x) * at) / length, y: a.y + ((b.y - a.y) * at) / length });
    }
    carried = length - (at - STEP);
  }
  points.push(shape[shape.length - 1]);
  return points;
}

/** Plans a drive from anywhere on campus to a stop on a road. */
export function planRoute(from: Point, heading: number, to: Point): Point[] {
  const joining = nearestRoadPoint(from);
  const corners = [from, ...roadCorners(joining, to, heading)];
  const distinct = corners.filter((p, i) => i === 0 || distance(p, corners[i - 1]) > 0.02);
  return distinct.length > 1 ? smooth(distinct) : [from];
}

export const routeStep = STEP;
