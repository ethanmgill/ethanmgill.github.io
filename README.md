# ethanmgill.github.io

My portfolio, built with [Astro](https://astro.build) and hosted on GitHub Pages.

```
npm install
npm run dev      # local preview
npm run build    # production build in dist/
npm test         # map routing and driving tests
```

Projects live in `src/content/projects/`, one Markdown file each. The fields are defined in `src/content.config.ts`. Categories and their page text are in `src/categories.ts`.

The home page map is in `src/scripts/map/`: `world.ts` (layout), `route.ts` (path planning), `simulation.ts` (cart and LiDAR), `render.ts` (drawing) and `index.ts` (page controls).
