import { Renderer } from "./render.ts";
import { Simulation, type Controls } from "./simulation.ts";
import { places, type PlaceId } from "./world.ts";

const KEYS: Record<string, keyof Controls> = {
  ArrowUp: "forward",
  ArrowDown: "back",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/** Connects the simulation to the page: canvas, signs, status line and project list. */
export function startMap(root: HTMLElement) {
  const canvas = root.querySelector("canvas")!;
  const status = root.querySelector<HTMLElement>("[data-status]")!;
  const open = root.querySelector<HTMLAnchorElement>("[data-open]")!;
  const autopilot = root.querySelector<HTMLButtonElement>("[data-autopilot]")!;
  const signs = [...root.querySelectorAll<HTMLButtonElement>("[data-sign]")];
  const listed = [...document.querySelectorAll<HTMLElement>("[data-place]")];
  const lessMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const names = new Map(signs.map((s) => [s.dataset.sign as PlaceId, s.textContent!.trim()]));
  const renderer = new Renderer(canvas);
  const sim = new Simulation();
  const controls: Controls = { forward: false, back: false, left: false, right: false };
  const releaseKeys = () => {
    for (const key of Object.values(KEYS)) controls[key] = false;
  };

  let shown = "";
  function showState() {
    const name = names.get(sim.targetId)!;
    const moving = sim.mode === "tour" || sim.mode === "visit";
    const text = sim.arrived
      ? `Stopped at ${name}`
      : sim.mode === "manual"
        ? "You’re driving"
        : sim.mode === "paused"
          ? "Paused"
          : `Driving to ${name}`;
    const state = [text, sim.mode, sim.targetId].join();
    if (state === shown) return;
    shown = state;
    // Announce what a visitor asked for, not every stop of the tour.
    status.setAttribute("aria-live", sim.mode === "tour" ? "off" : "polite");
    status.textContent = text;
    const offerPage = sim.mode !== "manual" || sim.arrived;
    open.hidden = !offerPage;
    open.href = `/${sim.targetId}/`;
    open.textContent = `Open the ${name} page`;
    autopilot.textContent = moving ? "Pause" : "Start autopilot";
    for (const sign of signs) {
      sign.classList.toggle("is-target", offerPage && sign.dataset.sign === sim.targetId);
    }
    for (const item of listed) {
      item.classList.toggle("is-target", offerPage && item.dataset.place === sim.targetId);
    }
  }

  function redraw() {
    renderer.draw(sim);
    showState();
  }

  function visit(id: PlaceId) {
    releaseKeys();
    if (lessMotion) sim.jumpTo(id);
    else sim.visit(id);
    redraw();
  }

  function layout() {
    if (!renderer.resize()) return;
    for (const sign of signs) {
      const place = places.find((p) => p.id === sign.dataset.sign)!;
      const x = (place.box.x0 + place.box.x1) / 2;
      const y = (place.box.y0 + place.box.y1) / 2;
      const { left, top } = renderer.toFraction(x, y, place.signHeight);
      sign.style.left = `${left * 100}%`;
      sign.style.top = `${top * 100}%`;
    }
    redraw();
  }

  for (const sign of signs) {
    sign.addEventListener("click", () => visit(sign.dataset.sign as PlaceId));
  }

  const placeUnder = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return renderer.placeAt(
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
    );
  };
  canvas.addEventListener("click", (event) => {
    const id = placeUnder(event);
    if (id) visit(id);
  });
  canvas.addEventListener("mousemove", (event) => {
    canvas.style.cursor = placeUnder(event) ? "pointer" : "";
  });

  autopilot.addEventListener("click", () => {
    releaseKeys();
    if (sim.mode === "tour" || sim.mode === "visit") sim.pause();
    else sim.resumeTour();
    showState();
  });

  root.addEventListener("keydown", (event) => {
    const control = KEYS[event.key];
    if (!control || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (sim.mode !== "manual") sim.takeWheel();
    controls[control] = true;
  });
  root.addEventListener("keyup", (event) => {
    const control = KEYS[event.key];
    if (control) controls[control] = false;
  });
  root.addEventListener("focusout", releaseKeys);
  window.addEventListener("blur", releaseKeys);

  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas);
  new ResizeObserver(layout).observe(canvas);

  if (lessMotion) sim.jumpTo("robotics");
  layout();

  let last = performance.now();
  function frame(now: number) {
    // Cap the step so returning to a background tab doesn't jump the cart.
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (visible && sim.mode !== "paused") {
      sim.step(dt, controls);
      redraw();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
