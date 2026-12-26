import {
  areaRadius,
  campsites,
  roads,
  towns,
  travelers,
  you,
  type Point,
  type Traveler,
} from "./world.ts";

/** private → asked → (declined | meeting → together) */
export type Stage = "private" | "asked" | "declined" | "meeting" | "together";

const SPEED = 34;
const MEETING_SPEED = 95;
const ANSWER_TIME = 1.4;
const CAMP_TIME = 1.2;
const GAP = 34;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function roadsFrom(town: string) {
  return roads
    .filter((r) => r.from === town || r.to === town)
    .map((r) =>
      r.from === town
        ? { to: r.to, points: r.points }
        : { to: r.from, points: [...r.points].reverse() },
    );
}

const length = (points: Point[]) =>
  points.reduce((sum, p, i) => (i ? sum + distance(p, points[i - 1]) : 0), 0);

/** Shortest list of towns to pass through, not counting the first. */
export function townsBetween(from: string, to: string): { stops: string[]; length: number } {
  const best = new Map<string, { cost: number; stops: string[] }>([[from, { cost: 0, stops: [] }]]);
  const open = new Set([from]);
  while (open.size) {
    const town = [...open].reduce((a, b) => (best.get(b)!.cost < best.get(a)!.cost ? b : a));
    open.delete(town);
    const { cost, stops } = best.get(town)!;
    if (town === to) return { stops, length: cost };
    for (const road of roadsFrom(town)) {
      const next = cost + length(road.points);
      if (next < (best.get(road.to)?.cost ?? Infinity)) {
        best.set(road.to, { cost: next, stops: [...stops, road.to] });
        open.add(road.to);
      }
    }
  }
  throw new Error(`No road from ${from} to ${to}`);
}

/** A van that wanders the roads, or drives to a town when told to. */
class Van {
  position: Point;
  angle = 0;
  /** The town ahead, or the one it is parked in. */
  town: string;
  parked = false;
  private cameFrom = "";
  private path: Point[] = [];
  private plan: string[] | null = null;
  private random: () => number;

  constructor(start: string, random: () => number) {
    this.town = start;
    this.position = { ...towns[start] };
    this.random = random;
  }

  driveTo(town: string) {
    this.plan = townsBetween(this.town, town).stops;
    this.parked = false;
  }

  wander() {
    this.plan = null;
    this.parked = false;
  }

  step(travel: number, onMove?: (p: Point) => void) {
    while (travel > 0 && !this.parked) {
      if (!this.path.length && !this.chooseRoad()) return;
      const next = this.path[0];
      const gap = distance(this.position, next);
      if (gap > 0.01) this.angle = Math.atan2(next.y - this.position.y, next.x - this.position.x);
      if (gap <= travel) {
        this.position = { ...next };
        this.path.shift();
        travel -= gap;
      } else {
        const t = travel / gap;
        this.position = {
          x: this.position.x + (next.x - this.position.x) * t,
          y: this.position.y + (next.y - this.position.y) * t,
        };
        travel = 0;
      }
      onMove?.(this.position);
    }
  }

  private chooseRoad(): boolean {
    const options = roadsFrom(this.town);
    let road;
    if (this.plan) {
      const next = this.plan.shift();
      if (!next) {
        this.parked = true;
        return false;
      }
      road = options.find((r) => r.to === next)!;
    } else {
      const onward = options.filter((r) => r.to !== this.cameFrom);
      road = onward[Math.floor(this.random() * onward.length)];
    }
    this.cameFrom = this.town;
    this.town = road.to;
    this.path = road.points.slice(1);
    return true;
  }
}

/** Another traveler: always known to the demo, but shown only as an area until they agree. */
export class Companion {
  stage: Stage = "private";
  /** 0 while only the area is shown, 1 once the van itself is. */
  reveal = 0;
  area: Point;
  readonly info: Traveler;
  readonly van: Van;
  waited = 0;
  /** Distance along your trail, once travelling together. */
  trailAt = 0;
  slot = 0;
  readonly blur: Blur;

  constructor(info: Traveler, random: () => number) {
    this.info = info;
    this.van = new Van(info.start, random);
    this.blur = new Blur(random);
    this.area = this.blur.around(this.van.position, 0);
  }
}

/** Offsets an area so its centre does not give the van away. */
class Blur {
  private angle: number;
  private reach: number;

  constructor(random: () => number) {
    this.angle = random() * Math.PI * 2;
    this.reach = areaRadius * (0.35 + random() * 0.4);
  }

  around(p: Point, dt: number): Point {
    this.angle += dt * 0.12;
    return {
      x: p.x + Math.cos(this.angle) * this.reach,
      y: p.y + Math.sin(this.angle) * this.reach,
    };
  }
}

export class CaravanSimulation {
  readonly companions: Companion[];
  readonly you: Van;
  yourArea: Point;
  camp: string | null = null;
  private yourBlur: Blur;
  private trail: { p: Point; at: number }[];
  private campTime = 0;

  constructor(seed = 7) {
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    this.you = new Van(you.start, random);
    this.yourBlur = new Blur(random);
    this.yourArea = this.yourBlur.around(this.you.position, 0);
    this.trail = [{ p: { ...this.you.position }, at: 0 }];
    this.companions = travelers.map((t) => new Companion(t, random));
  }

  /** The traveler you are waiting on or driving to meet, if any. */
  get pending(): Companion | undefined {
    return this.companions.find((c) => c.stage === "asked" || c.stage === "meeting");
  }

  sayHello(id: string): boolean {
    const companion = this.companions.find((c) => c.info.id === id);
    if (!companion || companion.stage !== "private" || this.pending) return false;
    companion.stage = "asked";
    companion.waited = 0;
    return true;
  }

  step(dt: number) {
    const pending = this.pending;
    if (pending?.stage === "asked") {
      pending.waited += dt;
      if (pending.waited >= ANSWER_TIME) this.answer(pending);
    }

    const meeting = this.companions.find((c) => c.stage === "meeting");
    this.you.step((meeting ? MEETING_SPEED : SPEED) * dt, (p) => this.recordTrail(p));
    this.yourArea = this.yourBlur.around(this.you.position, dt);

    for (const c of this.companions) {
      if (c.stage === "together") this.followYou(c, dt);
      else c.van.step((c === meeting ? MEETING_SPEED : SPEED) * dt);
      if (c.stage === "meeting" || c.stage === "together") c.reveal = Math.min(1, c.reveal + dt);
      c.area = c.blur.around(c.van.position, dt);
    }

    if (meeting && this.you.parked && meeting.van.parked) {
      this.campTime += dt;
      if (this.campTime >= CAMP_TIME) this.setOffTogether(meeting);
    }
  }

  private answer(companion: Companion) {
    if (!companion.info.agrees) {
      companion.stage = "declined";
      return;
    }
    companion.stage = "meeting";
    this.campTime = 0;
    // Pick the campsite that is quickest for whichever van is further away.
    const longest = (camp: string) =>
      Math.max(
        townsBetween(this.you.town, camp).length,
        townsBetween(companion.van.town, camp).length,
      );
    this.camp = campsites.reduce((a, b) => (longest(b) < longest(a) ? b : a));
    this.you.driveTo(this.camp);
    companion.van.driveTo(this.camp);
  }

  private setOffTogether(companion: Companion) {
    companion.slot = 1 + this.companions.filter((c) => c.stage === "together").length;
    companion.stage = "together";
    companion.trailAt = this.trailEnd;
    this.camp = null;
    this.you.wander();
  }

  private get trailEnd() {
    return this.trail[this.trail.length - 1].at;
  }

  private recordTrail(p: Point) {
    const last = this.trail[this.trail.length - 1];
    this.trail.push({ p: { ...p }, at: last.at + distance(last.p, p) });
    if (this.trail.length > 1200) this.trail.splice(0, 400);
  }

  private followYou(c: Companion, dt: number) {
    const goal = this.trailEnd - c.slot * GAP;
    if (goal <= c.trailAt) return;
    c.trailAt = Math.min(goal, c.trailAt + MEETING_SPEED * 1.2 * dt);
    const i = this.trail.findIndex((t) => t.at >= c.trailAt);
    const next = this.trail[i];
    const before = this.trail[Math.max(0, i - 1)];
    const span = next.at - before.at || 1;
    const t = (c.trailAt - before.at) / span;
    const { van } = c;
    const to = {
      x: before.p.x + (next.p.x - before.p.x) * t,
      y: before.p.y + (next.p.y - before.p.y) * t,
    };
    if (distance(to, van.position) > 0.01) {
      van.angle = Math.atan2(to.y - van.position.y, to.x - van.position.x);
    }
    van.position = to;
  }
}
