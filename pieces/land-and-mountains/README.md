# Land and Mountains

Chapter 02. A floating sky island, and two huge hands reaching out of the sky toward it. Rolling land with a mountain range along its far side sits on top, a craggy rock hangs beneath it, and below there is only open sky with banks of cloud far underneath. Each hand's palm is about as wide as the whole island. The view swings slowly around the scene, and holds still when reduced motion is on. There is no track or input yet.

## Files

| File | What it holds |
|---|---|
| `shape.js` | The world's shape as plain functions: noise, the rim, the top's height, how far the rock hangs, where cloud is thick. No scene objects, so builders and tests share it |
| `island.js` | Top and underside in one vertex buffer, drawn as a depth-only fill plus the grid rows as lines |
| `clouds.js` | The cloud layer: each unbroken run of thick cloud in a row is one straight segment |
| `hands.js` | Loads the two hand models, bakes them into world-space geometry where `HANDS` places them, and slices them into horizontal contour lines |
| `models/` | `left.glb` and `right.glb`, with their licence |
| `main.js` | Renderer, scene, shared materials, camera, resize and the animation loop |
| `island.test.js`, `hands.test.js` | The geometry is finite with in-range indices, the rock closes at the rim, the clouds are flat runs, each hand lands where it was placed, and the slicer cuts clean loops |

## How it's drawn

- **Hidden lines:** every surface has a depth-only fill (`colorWrite: false`) that draws first (`renderOrder = -1`). It hides the lines behind it without painting anything. Scene fog fades the ink into the ground with distance, so the hands pale as they recede up into the sky.
- **Top:** a square grid of parallel rows. Points past the rim are pulled onto it, so the rows end in the island's outline. The range stands on the far (−z) side and sinks to nothing at the rim.
- **Underside:** a polar grid whose rings run from the rim down to the tip, spaced evenly in depth, so the rock reads in horizontal strata.
- **Clouds:** lines only, with no fill, so the sky shows through.
- **Hands:** each entry in `HANDS` sets where the middle fingertip lands, which way the fingers point, and which way the palm faces. The rigged models are frozen in their rest pose (an open hand) and baked once into plain world-space geometry, so nothing is skinned at draw time. They are drawn as cuts through horizontal planes `STEP` apart, the same horizontal strata as the rock.

## Performance

- 5 draw calls a frame: island fill and lines, clouds, hands fill and lines. Every line shares one material, and every fill shares one depth-only material.
- The island's fill and lines share one position attribute, so it uploads to the GPU once. Its indices fit in 16 bits.
- The island and clouds are built at load in about 20 ms and drawn at once. The hands load in parallel (2 × 94 KB, no textures) and appear when ready; if they fail, the island stays and the console says why.
- Nothing in the scene moves, so `scene.matrixWorldAutoUpdate` is off and only the camera updates.
- The camera's far plane sits just past the fog's end, since nothing beyond it shows. This also keeps depth precision.
- Pixel ratio is capped at 2. With reduced motion, the loop draws only after a resize, a settings change, or the hands arriving.

## Tunables

- `shape.js`: `R` (island radius), `rim` (how ragged the edge is), `DEEP` (how far the rock hangs), the range height `9` in `top`, `CLOUD_Y`, and the `.15` threshold in `thick` (cloud coverage).
- `island.js`: `N`, `ANG`, `RINGS` (line counts).
- `clouds.js`: `SIZE`, `COLS`, `ROWS`.
- `hands.js`: `S` (hand scale), `STEP` (slice spacing), and `tip`, `reach` and `palm` for each hand in `HANDS`.
- `main.js`: `FOG_NEAR`, `FOG_FAR`, `CAM_R`, `CAM_Y`, `LOOK_Y`.

## Credits

The hand models are the generic hands from [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles) (`@webxr-input-profiles/assets` 1.0.20), MIT licence, © 2019 Amazon. The licence text is in `models/LICENSE.md` and must stay with the models.
