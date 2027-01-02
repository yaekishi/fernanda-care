# Fernanda Care
Jogo 3D mobile de automação industrial (Three.js + GitHub Pages, sem
backend/bundler). Fernanda é a CEO, Sidney administra a fábrica e Ravena
circula pelo cenário. Build atual: `VS06-v24-20270102` (VS06 · v24).

## Run
Serve the folder over HTTP (GitHub Pages or local static server). ES modules do not run reliably from `file://`.

## Controls
Use the on-screen joystick to move Sidney (collision with the factory,
stations and props; sliding along walls). +/− adjust camera zoom.
Build button/menu opens station construction; the Factory panel delivers
orders. Progress autosaves locally (dirty flag + flush when the app is
hidden/closed); the ↺ button resets with confirmation.

## Diagnostics
Open with `?debug=perf` for an on-screen overlay (build, active cache,
FPS average/instant, frame time, draw calls, triangles, DPR, WebGL state)
and visible collider outlines. In the browser console,
`gameDiagnostics()` returns the same data.

## Tests
`node tests/run-tests.mjs` — save schema/migration/backup/autosave,
production persistence and collision, using the real modules.

## Important
Requires iPhone visual/performance validation after each publish. Art is
procedural prototype geometry, not final premium asset production.
