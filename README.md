# GitHub Galaxy

An interactive 3D cosmic universe that turns high-star GitHub repositories into glowing starburst nebula clusters on a pure `#050508` deep-space canvas.

Zero backend, zero paid APIs — ready to deploy straight to Vercel.

## Features

- **22 Starburst Nebula Clusters**: Organic 3D radial bursts across 18 engineering domains plus 4 regional/language clusters (`In Spanish or Portuguese`, `In Chinese`, `In Japanese`, `In Korean`).
- **GPU-Accelerated 60 FPS Rendering**: Custom GLSL soft radial-glow shaders, additive blending, volumetric billboarded nebula cores, and SDF pulsing orbital rings rendered in minimal draw calls via `@react-three/fiber` and `three`.
- **Instant Starter Universe + Live GitHub Fallback**: Loads with 408 curated high-star public repositories immediately, plus live search against `api.github.com` (including direct `owner/repo` lookup and `Newly Created` discovery) cached in `localStorage` with a 30-minute TTL.
- **Cinematic Camera Navigation**: Damped `OrbitControls`, cluster click-to-enter, distance-based LOD `owner/repo` labels, and a hyperspace search warp with FOV widening and star streaks.
- **Dynamic Sort Modes**: Switch between *Top Stars*, *Hidden Gems*, *Most Popular*, *Hype / Trending*, and *Newly Created* to dynamically shift star glow intensity across the galaxy.
- **Minimal Floating Glass HUD**: Frosted search bar, hover tooltip, collapsible detail card, sortable Quick List synced to camera warp, and optional `localStorage`-only GitHub Token modal.

## Keyboard Shortcuts

- `/` — Focus search bar
- `Enter` (in search) — Warp to matching repo or cluster
- `Enter` (with a star selected) — Open the repository on GitHub in a new tab
- `Esc` — Smoothly reset to the full Universe View and close panels

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## Deploy to Vercel

Push this repository to GitHub and import it in [Vercel](https://vercel.com). `vercel.json` is preconfigured for Vite SPA routing.
