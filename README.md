# tetris-demo

**Block Drop**: a falling-blocks puzzle game for iPhone, made with plain HTML, CSS and JavaScript. It has no build step, no libraries, and it works offline once it has loaded.

Play it: https://adriangpolanco.github.io/tetris-demo/

## Controls

| Action | Buttons | Board gesture | Keyboard |
|---|---|---|---|
| Move | ◀ ▶ (hold to repeat) | Drag sideways | ← → |
| Rotate | ⟲ ⟳ | Tap | ↑ / X, Z |
| Soft drop | ▼ | Drag down | ↓ |
| Hard drop | Wide drop button | Flick down | Space |
| Hold | HOLD | Flick up | C / Shift |
| Pause | ❚❚ (side panel) | — | P / Esc |

## Features

- 7-piece bag, standard rotation with wall kicks, ghost piece, hold, 3-piece preview
- Levels every 10 lines, speed-up curve, lock delay
- Scoring: singles to quads, T-spins, back-to-back, combos, perfect clears
- Best score saved on the device; generated sound effects with a mute button
- Pauses itself when you leave the app
- Can be added to the Home Screen and played offline

## Files

```
index.html             page and controls
css/style.css          layout (safe areas, touch buttons)
js/game.js             the whole game
sw.js                  offline cache (bump VERSION when files change)
manifest.webmanifest   Home Screen app settings
icons/                 app icons
```

© 2026 adrian garcia · adtiangpolanco@gmail.com
