import { SCAN_LIFETIME, type Simulation } from "./simulation.ts";
import {
  places,
  roadEnd,
  roadHalfWidth,
  roadLines,
  scenery,
  trees,
  type Box,
  type PlaceId,
  type Tree,
} from "./world.ts";

type Ctx = CanvasRenderingContext2D;
type XYZ = [number, number, number];

const colors = {
  ground: "#1f4b4b",
  block: "#28595a",
  shadow: "rgba(6,24,28,.32)",
  road: "#15323a",
  kerb: "#3a6c6e",
  dash: "#5f8b8c",
  wall: "#6f9896",
  wallDeep: "#4d7779",
  scenery: "#416b6d",
  windowDark: "#1d3f46",
  windowLit: "#ffc56b",
  signal: "#fb923c",
  signalDeep: "#c2410c",
  steel: "#a9c2bf",
  concrete: "#93aaa6",
  roof: "#b95631",
  cream: "#d9ddd0",
  cart: "#f7faf9",
  rubber: "#0c1c20",
  seat: "#3b2a20",
  scan: "#9bf6e4",
};

/** Half the width of the loop on screen, in world units, plus a margin. */
const VIEW_HALF_WIDTH = 13;
const VIEW_CENTRE = -0.55;

const shades = new Map<string, string>();
function shade(hex: string, amount: number): string {
  const key = hex + amount.toFixed(2);
  let value = shades.get(key);
  if (!value) {
    const n = parseInt(hex.slice(1), 16);
    const channel = (shift: number) => Math.min(255, Math.round(((n >> shift) & 255) * amount));
    value = `rgb(${channel(16)},${channel(8)},${channel(0)})`;
    shades.set(key, value);
  }
  return value;
}

export class Renderer {
  private ctx: Ctx;
  private scale = 1;
  private originX = 0;
  private originY = 0;
  private ground = document.createElement("canvas");
  private canvas: HTMLCanvasElement;
  private scene: { depth: number; draw: (sim: Simulation) => void }[];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.scene = [
      ...trees.map((tree) => ({ depth: tree.x + tree.y, draw: () => this.tree(tree) })),
      ...scenery.map((box) => ({
        depth: (box.x0 + box.x1 + box.y0 + box.y1) / 2,
        draw: () => this.block(box),
      })),
      ...places.map(({ id, box }, index) => ({
        depth: (box.x0 + box.x1 + box.y0 + box.y1) / 2,
        draw: (sim: Simulation) => {
          this.building(id, box, sim.time);
          this.scanHits(sim, index);
        },
      })),
    ].sort((a, b) => a.depth - b.depth);
  }

  /** Matches the canvas to its size on the page. Returns false if it has none. */
  resize(): boolean {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return false;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(clientWidth * ratio);
    this.canvas.height = Math.round(clientHeight * ratio);
    this.scale = this.canvas.width / (VIEW_HALF_WIDTH * 2);
    this.originX = this.canvas.width / 2;
    this.originY = this.canvas.height / 2 - VIEW_CENTRE * this.scale;
    this.paintGround();
    return true;
  }

  /** Position on the canvas as fractions of its size. */
  toFraction(x: number, y: number, z: number): { left: number; top: number } {
    const [px, py] = this.project(x, y, z);
    return { left: px / this.canvas.width, top: py / this.canvas.height };
  }

  /** Which place, if any, is drawn at these fractions of the canvas. */
  placeAt(left: number, top: number): PlaceId | undefined {
    const px = left * this.canvas.width;
    const py = top * this.canvas.height;
    return places.find(({ box }) => {
      const west = this.project(box.x0, box.y1, 0);
      const east = this.project(box.x1, box.y0, 0);
      const back = this.project(box.x0, box.y0, box.height);
      const front = this.project(box.x1, box.y1, 0);
      return px > west[0] && px < east[0] && py > back[1] && py < front[1];
    })?.id;
  }

  draw(sim: Simulation) {
    const { ctx } = this;
    ctx.lineJoin = "round";
    ctx.drawImage(this.ground, 0, 0);
    this.scanOnGround(sim);
    this.parkingMark(sim);

    const cartDepth = sim.position.x + sim.position.y;
    let cartDrawn = false;
    for (const item of this.scene) {
      if (!cartDrawn && item.depth > cartDepth) {
        this.cart(sim);
        cartDrawn = true;
      }
      item.draw(sim);
    }
    if (!cartDrawn) this.cart(sim);
  }

  private project(x: number, y: number, z: number): [number, number] {
    return [
      this.originX + (x - y) * this.scale,
      this.originY + ((x + y) / 2 - z) * this.scale,
    ];
  }

  private fill(points: XYZ[], color: string | CanvasGradient, ctx = this.ctx) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...this.project(...p));
    ctx.closePath();
    ctx.fill();
  }

  private line(points: XYZ[], color: string, width: number, ctx = this.ctx) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * this.scale;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...this.project(...p));
    ctx.stroke();
  }

  /** A box turned by `heading` around (cx, cy); a and b are its extents along and across. */
  private box(
    cx: number,
    cy: number,
    heading: number,
    [a0, a1]: [number, number],
    [b0, b1]: [number, number],
    [z0, z1]: [number, number],
    color: string,
  ) {
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const corners = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => [
      cx + a * cos - b * sin,
      cy + a * sin + b * cos,
    ]);
    corners.forEach(([x, y], i) => {
      const [nx, ny] = corners[(i + 1) % 4];
      const length = Math.hypot(nx - x, ny - y) || 1;
      const outX = (ny - y) / length;
      const outY = -(nx - x) / length;
      if (outX + outY <= 0.001) return;
      const light = 0.68 + 0.17 * (outY - outX);
      this.fill([[x, y, z0], [nx, ny, z0], [nx, ny, z1], [x, y, z1]], shade(color, light));
    });
    this.fill(corners.map(([x, y]) => [x, y, z1]), color);
  }

  private prism(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, color: string) {
    this.box(0, 0, 0, [x0, x1], [y0, y1], [z0, z1], color);
  }

  /** Rectangle on the wall facing down-left (constant y). */
  private onLeft(y: number, x0: number, x1: number, z0: number, z1: number, color: string) {
    this.fill([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], color);
  }

  /** Rectangle on the wall facing down-right (constant x). */
  private onRight(x: number, y0: number, y1: number, z0: number, z1: number, color: string) {
    this.fill([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], color);
  }

  private windows(b: Box, z0: number, rows: number, columns: number, lit: number) {
    const width = (b.x1 - b.x0) / columns;
    const depth = (b.y1 - b.y0) / columns;
    for (let row = 0; row < rows; row++) {
      const low = z0 + row * 0.46;
      for (let c = 0; c < columns; c++) {
        const on = (row * 5 + c * 3 + rows) % 7 < lit;
        const x = b.x0 + c * width;
        const y = b.y0 + c * depth;
        const color = on ? colors.windowLit : colors.windowDark;
        this.onLeft(b.y1, x + width * 0.22, x + width * 0.78, low, low + 0.26, color);
        const other = (row * 3 + c * 5) % 7 < lit;
        this.onRight(
          b.x1,
          y + depth * 0.22,
          y + depth * 0.78,
          low,
          low + 0.26,
          other ? shade(colors.windowLit, 0.86) : shade(colors.windowDark, 0.85),
        );
      }
    }
  }

  private paintGround() {
    this.ground.width = this.canvas.width;
    this.ground.height = this.canvas.height;
    const ctx = this.ground.getContext("2d")!;
    ctx.fillStyle = colors.ground;
    ctx.fillRect(0, 0, this.ground.width, this.ground.height);

    const rect = (x0: number, y0: number, x1: number, y1: number, color: string) =>
      this.fill([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], color, ctx);

    const edge = roadEnd + 1.35;
    rect(-edge, -edge, edge, edge, colors.block);
    const roads = (half: number, color: string) => {
      for (const line of roadLines) {
        rect(line - half, -roadEnd - half, line + half, roadEnd + half, color);
        rect(-roadEnd - half, line - half, roadEnd + half, line + half, color);
      }
    };
    roads(roadHalfWidth + 0.09, colors.kerb);
    roads(roadHalfWidth, colors.road);

    for (const line of roadLines) {
      for (const start of [-6, 0]) {
        for (let at = start + 1.1; at < start + 5; at += 0.8) {
          rect(line - 0.03, at, line + 0.03, at + 0.4, colors.dash);
          rect(at, line - 0.03, at + 0.4, line + 0.03, colors.dash);
        }
      }
    }

    // Light comes from the left, so shadows fall towards +x.
    for (const b of [...places.map((p) => p.box), ...scenery]) {
      rect(b.x1, b.y0, b.x1 + b.height * 0.45, b.y1, colors.shadow);
    }
    for (const t of trees) {
      const [x, y] = this.project(t.x + 0.22, t.y - 0.05, 0);
      ctx.fillStyle = colors.shadow;
      ctx.beginPath();
      ctx.ellipse(x, y, 0.42 * t.size * this.scale, 0.21 * t.size * this.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private tree({ x, y, size }: Tree) {
    const { ctx, scale } = this;
    this.line([[x, y, 0], [x, y, 0.3 * size]], "#4a3a2c", 0.09);
    for (const [low, high, radius] of [[0.22, 0.85, 0.4], [0.55, 1.12, 0.32], [0.88, 1.4, 0.22]]) {
      const [cx, base] = this.project(x, y, low * size);
      const [, tip] = this.project(x, y, high * size);
      const r = radius * size * scale;
      for (const [from, to, color] of [
        [0, Math.PI, "#3f8370"],
        [0, Math.PI / 2, "#2c6558"],
      ] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx, tip);
        ctx.ellipse(cx, base, r, r * 0.5, 0, from, to);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private block(b: Box) {
    this.prism(b.x0, b.y0, b.x1, b.y1, 0, b.height, colors.scenery);
    this.windows(b, 0.3, Math.floor((b.height - 0.25) / 0.46), 3, 2);
  }

  private building(id: PlaceId, b: Box, time: number) {
    if (id === "robotics") this.workshop(b);
    else if (id === "software") this.office(b);
    else if (id === "about") this.house(b);
    else this.buildingSite(b, time);
  }

  /** Robotics: a workshop with an open bay and a robot arm on the roof. */
  private workshop(b: Box) {
    const h = b.height;
    this.prism(b.x0, b.y0, b.x1, b.y1, 0, h, colors.wall);
    this.onLeft(b.y1, b.x0, b.x1, h - 0.24, h - 0.12, colors.signal);
    this.onRight(b.x1, b.y0, b.y1, h - 0.24, h - 0.12, shade(colors.signal, 0.75));
    this.onLeft(b.y1, b.x0 + 0.3, b.x0 + 1.5, 0, 1.15, colors.windowLit);
    for (let z = 0.75; z < 1.15; z += 0.13) {
      this.onLeft(b.y1, b.x0 + 0.3, b.x0 + 1.5, z, z + 0.09, colors.steel);
    }
    this.onLeft(b.y1, b.x0 + 1.9, b.x0 + 2.7, 0, 1.15, colors.wallDeep);
    for (let z = 0.1; z < 1.1; z += 0.2) {
      this.onLeft(b.y1, b.x0 + 1.9, b.x0 + 2.7, z, z + 0.04, colors.windowDark);
    }
    for (let y = b.y0 + 0.3; y < b.y1 - 0.4; y += 0.65) {
      this.onRight(b.x1, y, y + 0.42, 0.7, 1.15, shade(colors.windowLit, 0.86));
    }
    this.prism(b.x0 + 0.3, b.y0 + 0.3, b.x0 + 0.9, b.y0 + 0.9, h, h + 0.25, colors.steel);

    const x = b.x1 - 1.15;
    const y = b.y1 - 1.15;
    this.prism(x - 0.3, y - 0.3, x + 0.3, y + 0.3, h, h + 0.18, colors.windowDark);
    const joints: XYZ[] = [[x, y, h + 0.18], [x - 0.15, y + 0.15, h + 0.95], [x + 0.5, y - 0.5, h + 1.2], [x + 0.72, y - 0.72, h + 0.85]];
    this.ctx.lineCap = "round";
    this.line(joints.slice(0, 2), colors.signal, 0.2);
    this.line(joints.slice(1, 3), colors.signal, 0.16);
    this.line(joints.slice(2), colors.steel, 0.1);
    this.ctx.lineCap = "butt";
    for (const joint of joints.slice(0, 3)) this.dot(joint, 0.09, colors.windowDark);
  }

  /** Software and AI: an office with lights on upstairs. */
  private office(b: Box) {
    this.prism(b.x0, b.y0, b.x1, b.y1, 0, 1.35, colors.wall);
    this.windows({ ...b, height: 1.35 }, 0.35, 2, 5, 4);
    const top: Box = { x0: b.x0 + 0.25, y0: b.y0 + 0.25, x1: b.x1 - 0.7, y1: b.y1 - 0.7, height: 2.35 };
    this.prism(top.x0, top.y0, top.x1, top.y1, 1.35, 2.35, colors.wall);
    this.windows(top, 1.5, 2, 3, 5);
    this.prism(b.x1 - 0.5, b.y1 - 0.5, b.x1 - 0.2, b.y1 - 0.2, 1.35, 1.52, colors.steel);
    const mast: [number, number] = [(top.x0 + top.x1) / 2, (top.y0 + top.y1) / 2];
    this.line([[...mast, 2.35], [...mast, 2.8]], colors.steel, 0.05);
    this.dot([...mast, 2.8], 0.07, colors.signal);
  }

  /** In progress: floors going up beside a crane. */
  private buildingSite(b: Box, time: number) {
    const mast: [number, number] = [b.x0 + 0.1, b.y0 + 0.1];
    this.prism(mast[0] - 0.12, mast[1] - 0.12, mast[0] + 0.12, mast[1] + 0.12, 0, 3.6, colors.signal);
    const x0 = b.x0 + 0.4;
    const y0 = b.y0 + 0.4;
    const floors = [0, 0.75, 1.5];
    floors.forEach((z, i) => {
      this.prism(x0, y0, b.x1, b.y1, z, z + 0.12, colors.concrete);
      if (i === floors.length - 1) return;
      for (const [x, y] of [[x0, y0], [b.x1 - 0.14, y0], [x0, b.y1 - 0.14], [(x0 + b.x1) / 2, b.y1 - 0.14], [b.x1 - 0.14, (y0 + b.y1) / 2], [b.x1 - 0.14, b.y1 - 0.14]]) {
        this.prism(x, y, x + 0.14, y + 0.14, z + 0.12, z + 0.75, colors.concrete);
      }
    });
    for (let x = x0 + 0.1; x < b.x1; x += 0.55) {
      this.line([[x, b.y1 - 0.1, 1.62], [x, b.y1 - 0.1, 2]], colors.signal, 0.035);
    }
    this.prism(x0 + 0.3, y0 + 0.3, x0 + 0.9, y0 + 0.8, 1.62, 1.85, colors.signalDeep);

    const swing = 0.55 + Math.sin(time * 0.35) * 0.5;
    const tip: XYZ = [mast[0] + Math.cos(swing) * 2.5, mast[1] + Math.sin(swing) * 2.5, 3.6];
    const tail: XYZ = [mast[0] - Math.cos(swing) * 0.8, mast[1] - Math.sin(swing) * 0.8, 3.6];
    const hook: XYZ = [mast[0] + Math.cos(swing) * 2, mast[1] + Math.sin(swing) * 2, 3.6];
    this.line([tail, tip], colors.signal, 0.12);
    this.line([tail, [...mast, 4.05], tip], colors.steel, 0.03);
    this.line([[...mast, 3.6], [...mast, 4.05]], colors.signal, 0.1);
    this.line([hook, [hook[0], hook[1], 2.75]], colors.steel, 0.03);
    this.box(hook[0], hook[1], swing, [-0.3, 0.3], [-0.08, 0.08], [2.6, 2.75], colors.steel);
  }

  /** About: a house with the lights on. */
  private house(b: Box) {
    const wall = 0.95;
    const middle = (b.y0 + b.y1) / 2;
    const over = 0.14;
    this.prism(b.x0, b.y0, b.x1, b.y1, 0, wall, colors.cream);
    this.fill([[b.x0 - over, b.y0 - over, wall - 0.08], [b.x1 + over, b.y0 - over, wall - 0.08], [b.x1 + over, middle, b.height], [b.x0 - over, middle, b.height]], shade(colors.roof, 0.72));
    this.fill([[b.x1, b.y0, wall], [b.x1, b.y1, wall], [b.x1, middle, b.height]], shade(colors.cream, 0.51));
    this.onLeft(b.y1, b.x0 + 0.95, b.x0 + 1.4, 0, 0.68, colors.signalDeep);
    for (const x of [b.x0 + 0.25, b.x0 + 1.7]) this.onLeft(b.y1, x, x + 0.45, 0.32, 0.7, colors.windowLit);
    for (const y of [b.y0 + 0.4, b.y0 + 1.5]) this.onRight(b.x1, y, y + 0.45, 0.32, 0.7, colors.windowLit);
    this.prism(b.x0 + 0.4, middle - 0.55, b.x0 + 0.7, middle - 0.25, 0.9, b.height + 0.2, colors.concrete);
    this.fill([[b.x0 - over, b.y1 + over, wall - 0.08], [b.x1 + over, b.y1 + over, wall - 0.08], [b.x1 + over, middle, b.height], [b.x0 - over, middle, b.height]], colors.roof);
    this.line([[b.x1 + over, b.y1 + over, wall - 0.08], [b.x1 + over, middle, b.height], [b.x1 + over, b.y0 - over, wall - 0.08]], shade(colors.roof, 0.7), 0.09);
  }

  private dot(at: XYZ, radius: number, color: string) {
    const [x, y] = this.project(...at);
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius * this.scale, 0, Math.PI * 2);
    this.ctx.fill();
  }

  private ring(x: number, y: number, z: number, radius: number, color: string, width: number) {
    // A ground circle is an ellipse twice as wide as it is tall in this projection.
    const [px, py] = this.project(x, y, z);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width * this.scale;
    this.ctx.beginPath();
    const r = radius * Math.SQRT2 * this.scale;
    this.ctx.ellipse(px, py, r, r / 2, 0, 0, Math.PI * 2);
    this.ctx.stroke();
  }

  private scanOnGround(sim: Simulation) {
    const { x, y } = sim.position;
    for (let i = 0; i < 3; i++) {
      const t = (sim.time * 0.45 + i / 3) % 1;
      this.ring(x, y, 0, 0.6 + t * 3.6, `rgba(155,246,228,${(0.3 * (1 - t)).toFixed(3)})`, 0.035);
    }
  }

  private parkingMark(sim: Simulation) {
    if (sim.mode === "manual") return;
    const { stop } = places[sim.target];
    this.ring(stop.x, stop.y, 0, 0.62, colors.signal, 0.07);
  }

  private scanHits(sim: Simulation, place: number) {
    const size = Math.max(1.5, 0.075 * this.scale);
    this.ctx.fillStyle = colors.scan;
    for (const hit of sim.scan) {
      if (hit.place !== place) continue;
      this.ctx.globalAlpha = (1 - hit.age / SCAN_LIFETIME) * 0.95;
      const [x, y] = this.project(hit.x, hit.y, hit.z);
      this.ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    this.ctx.globalAlpha = 1;
  }

  private cart(sim: Simulation) {
    const { x, y } = sim.position;
    const { heading } = sim;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const at = (a: number, b: number, z: number): XYZ => [x + a * cos - b * sin, y + a * sin + b * cos, z];

    this.fill([at(-0.85, -0.5, 0), at(0.9, -0.5, 0), at(0.9, 0.5, 0), at(-0.85, 0.5, 0)], colors.shadow);
    const beam = this.ctx.createLinearGradient(...this.project(...at(0.85, 0, 0)), ...this.project(...at(2.8, 0, 0)));
    beam.addColorStop(0, "rgba(255,205,110,.55)");
    beam.addColorStop(1, "rgba(255,205,110,0)");
    this.fill([at(0.85, -0.3, 0), at(2.8, -0.85, 0), at(2.8, 0.85, 0), at(0.85, 0.3, 0)], beam);

    type Part = [[number, number], [number, number], [number, number], string];
    const paint = (parts: Part[]) => {
      const depth = ([a, b]: Part) => {
        const [px, py] = at((a[0] + a[1]) / 2, (b[0] + b[1]) / 2, 0);
        return px + py;
      };
      for (const [a, b, z, color] of parts.sort((p, q) => depth(p) - depth(q))) {
        this.box(x, y, heading, a, b, z, color);
      }
    };

    const wheel = (a: number, b: number): Part => [[a - 0.19, a + 0.19], [b - 0.07, b + 0.07], [0, 0.34], colors.rubber];
    const wheels = [wheel(-0.55, -0.42), wheel(-0.55, 0.42), wheel(0.58, -0.42), wheel(0.58, 0.42)];
    const isNear = ([, b]: Part) => (b[0] + b[1]) * (cos - sin) > 0;
    paint(wheels.filter((w) => !isNear(w)));
    paint([[[-0.82, 0.84], [-0.4, 0.4], [0.17, 0.27], colors.signal]]);
    paint([[[-0.82, 0.84], [-0.4, 0.4], [0.27, 0.44], colors.cart]]);
    paint(wheels.filter(isNear));

    const posts: Part[] = [];
    for (const a of [-0.72, 0.42]) {
      for (const b of [-0.36, 0.36]) posts.push([[a - 0.025, a + 0.025], [b - 0.025, b + 0.025], [0.44, 1.28], colors.steel]);
    }
    paint([
      [[0.46, 0.84], [-0.38, 0.38], [0.44, 0.68], colors.cart],
      [[-0.3, 0.1], [-0.34, 0.34], [0.44, 0.62], colors.seat],
      [[-0.38, -0.29], [-0.34, 0.34], [0.44, 0.98], colors.seat],
      [[-0.8, -0.46], [-0.32, 0.32], [0.44, 0.7], colors.windowDark],
      ...posts,
    ]);
    if (cos + sin > 0) {
      for (const b of [-0.26, 0.26]) this.dot(at(0.85, b, 0.54), 0.06, "#ffe2a6");
    } else {
      for (const b of [-0.3, 0.3]) this.dot(at(-0.83, b, 0.36), 0.045, "#ff6b4a");
    }
    paint([[[-0.84, 0.56], [-0.43, 0.43], [1.28, 1.36], colors.cart]]);

    this.box(x - 0.12 * cos, y - 0.12 * sin, heading, [-0.09, 0.09], [-0.09, 0.09], [1.36, 1.44], colors.steel);
    const [lx, ly] = this.project(...at(-0.12, 0, 1.44));
    const r = 0.13 * this.scale;
    const { ctx } = this;
    ctx.fillStyle = colors.rubber;
    ctx.beginPath();
    ctx.ellipse(lx, ly, r, r / 2, 0, 0, Math.PI);
    ctx.ellipse(lx, ly - r * 1.3, r, r / 2, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colors.scan;
    ctx.beginPath();
    ctx.arc(lx + Math.cos(sim.scanAngle) * r * 0.7, ly - r * 0.45, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
}
