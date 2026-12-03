# Rings That Grow

Contour rings on a breathing, drifting land. Crystal trees rise out of the lines and shatter back into them; lone figures walk across, leaning into the slopes. With the track playing, bass hits shatter trees, the bass lifts the land, the highs make the lines shimmer, and silences stop the walkers.


## Controls

| Input | What it does |
|---|---|
| Drag (mouse, finger or pen), or arrow keys | Turn your head to look around |
| Scroll, pinch, or `+` / `-` | Zoom the lens in and out |
| Tap or click a standing tree | Shatter it |
| Space | Pause and resume (music too) |
| M | Play or stop the track |

The camera keeps drifting on its own path; your look is an offset on top of it, and after 4 seconds without input it eases back home. Looking turns the camera's head rather than moving it, so it never walks into the trees, which are planted clear of its path.

## Files

| File | What it holds |
|---|---|
| `land.js` | Shared clock and uniforms, the land's GLSL (`COMMON`), the rings mesh, and a JS mirror of the same noise so trees and walkers stand on the lines |
| `trees.js` | Tree design, the grow/shatter shader, planting, and `shatter()` |
| `walkers.js` | Instanced solid figures, their walk cycle, slope response and tree avoidance |
| `interaction.js` | Look-around offsets, pointer, wheel and pinch handling, and screen-space tree picking |
| `music.js` | Track loading, band envelopes, bass-hit detection, and how the music drives the uniforms |
| `main.js` | Renderer, camera, resize, buttons and the animation loop |

Any change to the noise, `height` or `warp` in `COMMON` must be mirrored in the JS functions of the same name in `land.js`, or the figures will float or sink.

## Tunables

- `music.js`: hit threshold `.45`, relief `1 + .8 * low`, line breathing `1 + 1.6 * high`, pace `.35 + 1.1 * full`, hush below `.03`
- `land.js`: `TREES`, `RAD` (field radius), `CAM_R` (camera distance), `DRIFT`, `LOOP`
- `walkers.js`: `WALKERS`, `FIG` (figure height), `EDGE`
- `interaction.js`: `LIMIT` (how far you can turn and zoom), `IDLE` (seconds before the view drifts home)
