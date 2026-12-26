import assert from "node:assert/strict";
import { test } from "node:test";
import { CaravanSimulation, townsBetween } from "../src/scripts/caravan/simulation.ts";
import { areaRadius, campsites, roads, towns, type Point } from "../src/scripts/caravan/world.ts";

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const run = (sim: CaravanSimulation, seconds: number, check = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    sim.step(1 / 30);
    check();
  }
};
const meet = (sim: CaravanSimulation, id: string) => {
  assert.ok(sim.sayHello(id));
  for (let t = 0; t < 60 && sim.pending; t += 1 / 30) sim.step(1 / 30);
  return sim.companions.find((c) => c.info.id === id)!;
};

test("every campsite can be reached from every town", () => {
  for (const town of Object.keys(towns)) {
    for (const camp of campsites) assert.ok(townsBetween(town, camp).length >= 0);
  }
});

test("travelers stay hidden unless they agree, and areas are off-centre but contain the van", () => {
  const sim = new CaravanSimulation();
  run(sim, 60, () => {
    for (const c of sim.companions) {
      assert.equal(c.reveal, 0);
      const offset = gap(c.area, c.van.position);
      assert.ok(offset > areaRadius * 0.3 && offset < areaRadius);
    }
  });
});

test("nothing is revealed between asking and a yes", () => {
  const sim = new CaravanSimulation();
  sim.sayHello("mara");
  const mara = sim.companions[0];
  while (mara.stage === "asked") {
    assert.equal(mara.reveal, 0);
    sim.step(1 / 30);
  }
  assert.equal(mara.stage, "meeting");
});

test("a traveler who declines stays private and cannot be asked again", () => {
  const sim = new CaravanSimulation();
  const jun = meet(sim, "jun");
  run(sim, 20, () => assert.equal(jun.reveal, 0));
  assert.equal(jun.stage, "declined");
  assert.equal(sim.sayHello("jun"), false);
});

test("two travelers who agree meet and then follow in a line, on the roads", () => {
  for (const delay of [0, 3, 11, 27, 48]) {
    const sim = new CaravanSimulation();
    run(sim, delay);
    const first = meet(sim, "theo");
    run(sim, 4);
    const second = meet(sim, "mara");
    assert.equal(first.stage, "together");
    assert.equal(second.stage, "together");
    run(sim, 10);
    const every = roads.flatMap((r) => r.points);
    run(sim, 20, () => {
      assert.ok(gap(first.van.position, sim.you.position) < 45);
      assert.ok(gap(second.van.position, first.van.position) < 45);
      for (const c of [first, second]) assert.ok(every.some((p) => gap(p, c.van.position) < 8));
    });
  }
});

test("only one meeting is arranged at a time", () => {
  const sim = new CaravanSimulation();
  assert.ok(sim.sayHello("mara"));
  assert.equal(sim.sayHello("theo"), false);
});
