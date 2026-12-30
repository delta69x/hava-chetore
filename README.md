# هوا چِطوره؟

A Persian (RTL) weather site with live data from [Open-Meteo](https://open-meteo.com) — no API key, no backend.

**Live:** https://hava-chetore.netlify.app

## Features

- Current conditions, hourly forecast (6 hours, expandable to 24) and a 7-day forecast
- Persian city search, saved cities, and per-visitor settings stored in `localStorage`
- Light/dark/auto theme, accent colors, °C/°F, and condition-based effects
- Smooth swipeable stat cards, draggable hourly strips, and a digit-roll live clock
- Responsive layout: single column with a floating tab bar on mobile, two columns on desktop
- Vazirmatn variable font, Persian digits throughout

Default city is Tehran. Weather and geocoding requests go directly from the browser to Open-Meteo.

## Develop

```sh
bun install
bun run build   # builds assets/ (app.js, app.css, fonts) from src/
bun run serve   # local preview at http://localhost:8123
```

The built `assets/` folder is not committed; the build regenerates it, including the Vazirmatn font files from `@fontsource-variable/vazirmatn`. To deploy, publish the project root (with `assets/` built) on any static host.
