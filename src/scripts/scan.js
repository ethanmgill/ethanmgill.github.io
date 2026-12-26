// Hero animation: a cart drives a loop while a simulated LiDAR maps the buildings around it.
(() => {
  const canvas = document.getElementById("scan");
  const ctx = canvas.getContext("2d");
  const W = 500, H = 400, RANGE = 190;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Buildings as [x, y, width, height]; the loop runs between them.
  const boxes = [
    [30, 28, 110, 34], [185, 18, 80, 40], [315, 30, 145, 30],
    [175, 150, 65, 95], [275, 140, 60, 50], [285, 215, 50, 45],
    [18, 130, 30, 120], [455, 110, 28, 85], [450, 245, 34, 90],
    [45, 345, 100, 30], [200, 350, 60, 32], [310, 345, 95, 32],
  ];
  const walls = boxes.flatMap(([x, y, w, h]) => [
    [x, y, x + w, y], [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h], [x, y + h, x, y],
  ]);

  // Rounded-rectangle-like loop (superellipse).
  const at = (t) => {
    const c = Math.cos(t), s = Math.sin(t);
    return [252 + 150 * Math.sign(c) * Math.sqrt(Math.abs(c)),
            202 + 102 * Math.sign(s) * Math.sqrt(Math.abs(s))];
  };
  // Resample the loop so the cart moves at constant speed.
  const path = [];
  let prev = at(0), carry = 0;
  for (let i = 1; i <= 20000; i++) {
    const p = at((i / 20000) * Math.PI * 2);
    carry += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
    if (carry >= 1) { path.push(p); carry = 0; }
  }

  const cast = (ox, oy, a) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = RANGE;
    for (const [x1, y1, x2, y2] of walls) {
      const ex = x2 - x1, ey = y2 - y1, d = dx * ey - dy * ex;
      if (Math.abs(d) < 1e-9) continue;
      const t = ((x1 - ox) * ey - (y1 - oy) * ex) / d;
      const u = ((x1 - ox) * dy - (y1 - oy) * dx) / d;
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
    }
    return best;
  };

  let points = [], step = 0, sweep = 0;
  const MAX = 5200;

  const advance = () => {
    step = (step + 0.7) % path.length;
    const [x, y] = path[Math.floor(step)];
    const rays = [];
    for (let i = 0; i < 26; i++) {
      sweep += 0.0437;
      const r = cast(x, y, sweep);
      if (r < RANGE) {
        const px = x + Math.cos(sweep) * r + (Math.random() - 0.5) * 1.8;
        const py = y + Math.sin(sweep) * r + (Math.random() - 0.5) * 1.8;
        points.push([px, py, r / RANGE]);
        if (i % 5 === 0) rays.push([px, py]);
      }
    }
    if (points.length > MAX) points = points.slice(-MAX);
    return rays;
  };

  const draw = (rays) => {
    const scale = canvas.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(230,238,237,.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.stroke();

    points.forEach(([x, y, r], i) => {
      const age = i / points.length;
      ctx.fillStyle = `hsla(${178 - r * 20},${55 - r * 15}%,${76 - r * 22}%,${0.2 + age * 0.75})`;
      ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    });

    const i = Math.floor(step), [x, y] = path[i], n = path[(i + 4) % path.length];
    ctx.strokeStyle = "rgba(251,146,60,.4)";
    ctx.lineWidth = 0.7;
    for (const [rx, ry] of rays) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(rx, ry); ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(n[1] - y, n[0] - x));
    ctx.fillStyle = "#fb923c";
    ctx.fillRect(-9, -5.5, 18, 11);
    ctx.fillStyle = "#0f262b";
    ctx.fillRect(2, -4, 3.5, 8);
    ctx.restore();
  };

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.width * H / W);
    draw([]);
  };

  // Start with a partly built map so the first frame is not empty.
  for (let i = 0; i < (still ? 900 : 260); i++) advance();
  resize();
  addEventListener("resize", resize);
  if (still) return;

  let visible = true, last = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const frame = (now) => {
    if (visible && now - last > 30) { last = now; draw(advance()); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
