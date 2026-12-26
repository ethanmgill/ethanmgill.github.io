import assert from "node:assert/strict";
import { test } from "node:test";
import { planRoute } from "../src/scripts/map/route.ts";
import { Simulation } from "../src/scripts/map/simulation.ts";
import { isBlocked, isOnRoad, places } from "../src/scripts/map/world.ts";

const idle = { forward: false, back: false, left: false, right: false };
const run = (sim: Simulation, seconds: number, controls = idle, check = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    sim.step(1 / 60, controls);
    check();
  }
};

test("routes between every pair of stops stay on the road and end at the stop", () => {
  for (const from of places) {
    for (const to of places) {
      for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const route = planRoute(from.stop, heading, to.stop);
        assert.ok(route.every((p) => isOnRoad(p)));
        assert.deepEqual(route.at(-1), to.stop);
      }
    }
  }
});

test("a visit from anywhere open on campus arrives", () => {
  for (let x = -7; x <= 7; x += 1) {
    for (let y = -7; y <= 7; y += 1) {
      if (isBlocked({ x, y }, 0.5)) continue;
      for (const place of places) {
        const sim = new Simulation();
        sim.position = { x, y };
        sim.visit(place.id);
        for (let t = 0; t < 14 && !sim.arrived; t += 1 / 60) sim.step(1 / 60, idle);
        assert.ok(sim.arrived, `${x},${y} to ${place.id}`);
        assert.equal(sim.targetId, place.id);
      }
    }
  }
});

test("the tour visits every place without touching a building", () => {
  const sim = new Simulation();
  const visited = new Set<string>();
  run(sim, 60, idle, () => {
    if (sim.arrived) visited.add(sim.targetId);
    assert.ok(!isBlocked(sim.position, 0.3));
  });
  assert.equal(visited.size, places.length);
});

test("manual driving never enters a building or leaves campus", () => {
  const sim = new Simulation();
  sim.takeWheel();
  for (let i = 0; i < 120; i++) {
    const controls = { forward: i % 7 !== 0, back: i % 7 === 0, left: i % 3 === 0, right: i % 5 === 0 };
    run(sim, 0.7, controls, () => assert.ok(!isBlocked(sim.position, 0.49)));
  }
});

test("pausing stops everything and resuming carries on", () => {
  const sim = new Simulation();
  run(sim, 1);
  sim.pause();
  const before = { ...sim.position };
  run(sim, 2);
  assert.deepEqual(sim.position, before);
  sim.resumeTour();
  run(sim, 1);
  assert.notDeepEqual(sim.position, before);
});
