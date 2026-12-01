# Friendship Galaxy ✦ (3D Edition)

An interactive 3D social constellation explorer built with **Three.js (WebGL)**, **Node.js**, **Express**, and **SQLite (`better-sqlite3`)**. Transform friends, shared memories, milestones, and overlapping communities into a navigable 3D cosmos.

## Key Capabilities

- **True Interactive 3D Galaxy (Three.js + WebGL)**:
  - Every friend is a 3D star with spatial depth, spectral/custom color, health-driven luminosity, and animated diffraction flares.
  - Overlapping friend groups form **3D Constellations** surrounded by layered volumetric-style nebula clouds and glowing filaments with animated energy pulses.
  - **Bridge Stars** (people in 2+ constellations) carry rotating golden orbital rings and inter-constellation golden links.
  - Smooth `OrbitControls` (drag to rotate, scroll/pinch to zoom, pan) plus cubic-eased camera flights when selecting stars or exploring constellations.
  - **Graceful 2D Canvas Fallback** automatically activates if WebGL is unavailable.
- **Friendship Profiles & Memories Timeline**:
  - View and edit friend name, uploaded profile photograph (or URL), friendship category, `friends_since` date with computed **friendship duration**, last-contacted date, shared interests, custom star color/label, and personal notes.
  - Capture **Memories & Milestones** with attached photographs (file upload or URL), dates, and milestone stars (`★`).
- **Constellation Management**:
  - Create, rename, recolor, explore, and delete constellations; assign friends to multiple constellations with one-click membership chips.
- **Friendship Intelligence Observatory**:
  - Orbit health distribution (`Bright ≤ 30d`, `Fading 31–90d`, `Dark > 90d or unset`), Friendship Pulse spotlight, fading connections, bridge stars, longest orbits, and upcoming friendship anniversaries.
  - *Note*: Health indicators are strictly **user-defined and illustrative** based on the contact dates you log—never an automated judgment of closeness.
- **Personalization & Space Poster Studio**:
  - Switch Nebula & Accent Themes (`Astral Indigo`, `Aurora Cyan`, `Supernova Violet`, `Solaris Gold`), Space Backdrops, Star Luminosity, default star tint, and visibility toggles—all persisted in SQLite.
  - Export high-resolution **Space Posters** (`16:9` 2560×1440, `9:16` 1440×2560, `1:1` 2048×2048) with live preview.
- **Accessibility & Performance**:
  - Respects `prefers-reduced-motion`, includes Orbit Drift pause/resume control, keyboard shortcuts (`/` to search, `R` to reset camera, `Esc` to dismiss), semantic native `<dialog>` modals, and adaptive mobile rendering.

## Requirements

- **Node.js 18+** (tested on Node 22)
- Build tools for `better-sqlite3` if prebuilt binaries aren't available for your platform (on macOS: `xcode-select --install`)

## Run Locally

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

To run syntax checks across backend and frontend modules:

```bash
npm run check
```

## Project Structure

```text
friendship-galaxy-v2/
├── server.js                  # Express API, static & Three.js vendor serving, Multer photo uploads
├── db.js                      # SQLite schema, safe migrations, starter cosmos seed, telemetry math
├── galaxy.db                  # Created locally on first start (gitignored)
├── public/
│   ├── index.html             # Semantic HUD, 3D stage, native <dialog> studios
│   ├── style.css              # Glassmorphic themeable UI, responsive & reduced-motion styles
│   ├── uploads/               # Uploaded profile & memory photos
│   └── js/
│       ├── main.js            # App state, search, profiles, constellations, intelligence, settings
│       ├── galaxy3d.js        # Three.js interactive 3D cosmos, camera flight, pulses, supernova FX
│       ├── galaxy2d.js        # Interactive 2D Canvas fallback when WebGL is unavailable
│       ├── poster.js          # High-resolution Space Poster / Wallpaper renderer
│       └── api.js             # Fetch & upload helpers
├── package.json
└── README.md
```

## Deploying

Because Friendship Galaxy uses local SQLite (`galaxy.db`) and local disk uploads (`public/uploads/`), deploy to a persistent-disk Node host (such as **Render**, **Railway**, **Fly.io**, or a **VPS** with a mounted volume):

1. Set environment variable `PORT` (defaults to `3000`).
2. Mount a persistent volume covering the project directory (or `galaxy.db` and `public/uploads/`).
3. Run `npm install --omit=dev` as the build step and `npm start` as the start command.
4. Put behind HTTPS (e.g., Nginx/Caddy or platform TLS) and add authentication middleware before exposing personal friend data publicly.
