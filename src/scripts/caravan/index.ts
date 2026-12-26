import { CaravanSimulation, type Companion, type Stage } from "./simulation.ts";
import { towns, type Point } from "./world.ts";

const stageText: Record<Stage, string> = {
  private: "Somewhere in this area",
  asked: "Asked to meet",
  declined: "Not right now",
  meeting: "Said yes, on the way to camp",
  together: "Traveling with you",
};

function news({ info, stage }: Companion): string {
  switch (stage) {
    case "asked":
      return `You asked ${info.name} to meet. Nothing is shared until they say yes.`;
    case "declined":
      return `${info.name} said not right now, so their location stays private.`;
    case "meeting":
      return `${info.name} said yes. You can now see each other, and you’re both driving to a campsite.`;
    case "together":
      return `You met ${info.name} and are traveling together.`;
    default:
      return "";
  }
}

/** Connects the demo to its SVG map, traveler list and buttons. */
export function startCaravan(root: HTMLElement) {
  const find = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const message = find<HTMLElement>("[data-message]");
  const pauseButton = find<HTMLButtonElement>("[data-pause]");
  const strangerButton = find<HTMLButtonElement>("[data-stranger]");
  const camp = find<SVGElement>("[data-camp]");
  const yourVan = find<SVGElement>("[data-your-van]");
  const yourArea = find<SVGElement>("[data-your-area]");
  const lessMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const opening = message.textContent!;

  let sim = new CaravanSimulation();
  let paused = lessMotion;
  let strangerView = false;
  const known = new Map<string, Stage>();

  const place = (el: SVGElement, p: Point, angle = 0) =>
    el.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${((angle * 180) / Math.PI).toFixed(1)})`);

  function draw() {
    place(yourVan, sim.you.position, sim.you.angle);
    place(yourArea, sim.yourArea);
    yourVan.style.opacity = strangerView ? "0" : "1";
    yourArea.style.opacity = strangerView ? "1" : "0";
    camp.style.opacity = sim.camp ? "1" : "0";
    if (sim.camp) place(camp, towns[sim.camp]);

    for (const c of sim.companions) {
      const van = find<SVGElement>(`[data-van="${c.info.id}"]`);
      const area = find<SVGElement>(`[data-area="${c.info.id}"]`);
      // A stranger has not been given your companions' locations either.
      const reveal = strangerView ? 0 : c.reveal;
      place(van, c.van.position, c.van.angle);
      place(area, c.area);
      van.style.opacity = String(reveal);
      area.style.opacity = String(1 - reveal);
      if (known.get(c.info.id) === c.stage) continue;
      known.set(c.info.id, c.stage);
      const row = find<HTMLElement>(`[data-traveler="${c.info.id}"]`);
      row.querySelector("[data-stage]")!.textContent = stageText[c.stage];
      row.querySelector<HTMLButtonElement>("button")!.hidden = c.stage !== "private";
      if (c.stage !== "private") message.textContent = news(c);
    }
  }

  function setPaused(value: boolean) {
    paused = value;
    pauseButton.textContent = paused ? "Play" : "Pause";
  }

  root.addEventListener("click", (event) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    const id = button.closest<HTMLElement>("[data-traveler]")?.dataset.traveler;
    if (id) {
      if (sim.sayHello(id)) {
        // The button disappears once used, so keep keyboard focus on its row.
        button.closest<HTMLElement>("[data-traveler]")!.focus();
        if (lessMotion) while (sim.pending) sim.step(1 / 30);
        else setPaused(false);
      } else if (sim.pending) {
        message.textContent = `You’re still waiting to meet ${sim.pending.info.name}. Try again in a moment.`;
      }
    } else if (button === pauseButton) {
      setPaused(!paused);
    } else if (button === strangerButton) {
      strangerView = !strangerView;
      strangerButton.setAttribute("aria-pressed", String(strangerView));
      message.textContent = strangerView
        ? "To travelers you haven’t met, your van is only a wide area too."
        : "Back to your own view.";
    } else {
      sim = new CaravanSimulation();
      message.textContent = opening;
    }
    draw();
  });

  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(root);
  setPaused(paused);
  draw();
  root.classList.add("is-ready");

  let last = performance.now();
  function frame(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (visible && !paused) {
      sim.step(dt);
      draw();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
