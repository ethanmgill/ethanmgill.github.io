import { planRoute, routeStep } from "./route.ts";
import { isBlocked, isOnRoad, places, type Box, type PlaceId, type Point } from "./world.ts";

export type Mode = "tour" | "visit" | "manual" | "paused";

export interface Controls {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
}

export interface ScanHit extends Point {
  z: number;
  /** Index into `places`, so the hit can be drawn with its building. */
  place: number;
  age: number;
}

const CRUISE = 2.5;
const VISIT_CRUISE = 5;
const ACCELERATION = 4;
const TURN_RATE = 4.5;
const PARK_TIME = 3;
const CART_RADIUS = 0.5;
const SCAN_RANGE = 6.5;
const RAYS_PER_SECOND = 900;
const SPIN_RATE = 14;
export const SCAN_LIFETIME = 2.2;

const angleBetween = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Distance along a ray to a box, or Infinity. */
function rayToBox(o: Point, dx: number, dy: number, b: Box): number {
  const tx = [(b.x0 - o.x) / dx, (b.x1 - o.x) / dx].sort((m, n) => m - n);
  const ty = [(b.y0 - o.y) / dy, (b.y1 - o.y) / dy].sort((m, n) => m - n);
  const near = Math.max(tx[0], ty[0]);
  return near > 0 && near <= Math.min(tx[1], ty[1]) ? near : Infinity;
}

/** The cart, its LiDAR and its autopilot. Knows nothing about the page. */
export class Simulation {
  position: Point = { x: -6, y: 1.2 };
  heading = -Math.PI / 2;
  speed = 0;
  mode: Mode = "tour";
  target = 0;
  arrived = false;
  time = 0;
  scan: ScanHit[] = [];
  scanAngle = 0;

  private route: Point[] = [];
  private progress = 0;
  private parked = 0;
  private rayDebt = 0;

  constructor() {
    this.setCourse(0);
  }

  get targetId(): PlaceId {
    return places[this.target].id;
  }

  resumeTour() {
    this.mode = "tour";
    this.setCourse(this.arrived ? (this.target + 1) % places.length : this.target);
  }

  pause() {
    this.mode = "paused";
  }

  visit(id: PlaceId) {
    this.mode = "visit";
    this.setCourse(places.findIndex((p) => p.id === id));
  }

  /** Go straight to a stop with no animation, for people who prefer less motion. */
  jumpTo(id: PlaceId) {
    this.visit(id);
    this.position = { ...this.route[this.route.length - 1] };
    const before = this.route[Math.max(0, this.route.length - 4)];
    if (this.route.length > 1) {
      this.heading = Math.atan2(this.position.y - before.y, this.position.x - before.x);
    }
    this.speed = 0;
    this.arrived = true;
    this.mode = "paused";
    this.scan = [];
    this.scanFor(0.8);
  }

  takeWheel() {
    this.mode = "manual";
    this.arrived = false;
  }

  step(dt: number, controls: Controls) {
    if (this.mode === "paused") return;
    this.time += dt;
    if (this.mode === "manual") this.drive(dt, controls);
    else this.follow(dt);
    this.scanFor(dt);
  }

  private setCourse(target: number) {
    this.target = target;
    this.arrived = false;
    this.parked = 0;
    this.progress = 0;
    this.route = planRoute(this.position, this.heading, places[target].stop);
  }

  private follow(dt: number) {
    if (this.arrived) {
      this.speed = 0;
      this.parked += dt;
      if (this.mode === "tour" && this.parked > PARK_TIME) {
        this.setCourse((this.target + 1) % places.length);
      }
      return;
    }

    const last = this.route.length - 1;
    const remaining = (last - this.progress) * routeStep;
    const index = Math.min(Math.floor(this.progress), last);
    const ahead = this.route[Math.min(index + 3, last)];
    const behind = this.route[Math.max(0, Math.min(index, last - 3))];
    if (last > 0) {
      const wanted = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
      const error = angleBetween(this.heading, wanted);
      this.heading += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, error));
      const cruise = this.mode === "visit" ? VISIT_CRUISE : CRUISE;
      // Slow down for the stop, and turn on the spot when facing the wrong way.
      const limit =
        Math.min(cruise, Math.sqrt(2 * ACCELERATION * remaining) + 0.15) *
        Math.max(0, Math.cos(error));
      this.speed = Math.min(limit, Math.max(0, this.speed) + ACCELERATION * dt);
      this.progress = Math.min(last, this.progress + (this.speed * dt) / routeStep);
    }
    const at = Math.floor(this.progress);
    const a = this.route[at];
    const b = this.route[Math.min(at + 1, last)];
    const t = this.progress - at;
    this.position = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (this.progress >= last) this.arrived = true;
  }

  private drive(dt: number, controls: Controls) {
    const throttle = Number(controls.forward) - Number(controls.back);
    const steer = Number(controls.right) - Number(controls.left);
    const top = isOnRoad(this.position) ? 4.2 : 2.4;
    const goal = throttle > 0 ? top : throttle < 0 ? -top / 2 : 0;
    const change = ACCELERATION * 1.4 * dt;
    this.speed += Math.max(-change, Math.min(change, goal - this.speed));
    this.heading += steer * Math.max(-1, Math.min(1, this.speed / 1.4)) * 2.4 * dt;

    const next = {
      x: this.position.x + Math.cos(this.heading) * this.speed * dt,
      y: this.position.y + Math.sin(this.heading) * this.speed * dt,
    };
    // Slide along whatever we touch instead of sticking to it.
    if (!isBlocked(next, CART_RADIUS)) this.position = next;
    else if (!isBlocked({ x: next.x, y: this.position.y }, CART_RADIUS)) this.position.x = next.x;
    else if (!isBlocked({ x: this.position.x, y: next.y }, CART_RADIUS)) this.position.y = next.y;
    else this.speed = 0;

    const near = places.findIndex(
      ({ stop }) => Math.hypot(stop.x - this.position.x, stop.y - this.position.y) < 1.3,
    );
    this.arrived = near !== -1;
    if (near !== -1) this.target = near;
  }

  private scanFor(dt: number) {
    for (const hit of this.scan) hit.age += dt;
    this.scan = this.scan.filter((hit) => hit.age < SCAN_LIFETIME);
    this.rayDebt += RAYS_PER_SECOND * dt;
    const rays = Math.floor(this.rayDebt);
    this.rayDebt -= rays;
    for (let i = 0; i < rays; i++) {
      this.scanAngle += SPIN_RATE / RAYS_PER_SECOND;
      const dx = Math.cos(this.scanAngle);
      const dy = Math.sin(this.scanAngle);
      let nearest = SCAN_RANGE;
      let place = -1;
      places.forEach(({ box }, index) => {
        const d = rayToBox(this.position, dx, dy, box);
        if (d < nearest) [nearest, place] = [d, index];
      });
      if (place === -1) continue;
      const x = this.position.x + dx * nearest;
      const y = this.position.y + dy * nearest;
      const { box } = places[place];
      // Only the two walls that face the viewer can be seen.
      const visible = Math.abs(x - box.x1) < 1e-6 || Math.abs(y - box.y1) < 1e-6;
      if (visible) {
        const z = (Math.floor(Math.random() * 9) / 9) * Math.min(1.5, box.height) + 0.08;
        this.scan.push({ x, y, z, place, age: 0 });
      }
    }
  }
}
