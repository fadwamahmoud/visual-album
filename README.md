# Visual Album

A concept visual album: one generative three.js piece per track, driven by its music. Built with three.js and Vite, published to GitHub Pages.

| # | Piece | Folder |
|---|---|---|
| 01 | Rings That Grow | [`pieces/rings-that-grow`](pieces/rings-that-grow/README.md) |
| 02 | Land and Mountains | [`pieces/land-and-mountains`](pieces/land-and-mountains/README.md) |

```bash
npm install
npm run dev       # album page at /, each piece at /pieces/<name>/
npm run build     # static site in dist/, runs from any folder
npm test          # every *.test.js in the repo
```

## Layout

```
index.html                    album page: the track list
pieces/<name>/                one piece: its index.html, scene code, styles and README
pieces/<name>/reel.html       its 9:16 version for Instagram Reels, if it has one (built like index.html)
renders/                      videos rendered from a reel, local only (ignored by git)
tracks/<track>.<ext>.enc      that piece's track (.mp3 or .m4a), encrypted (the only form committed)
public/tracks/<track>.<ext>   the plain track, local only (ignored by git)
.github/workflows/deploy.yml  test, decrypt, build and publish
```

Each piece is self-contained. When a second piece needs something an earlier one already has (music analysis, look-around controls, renderer setup), copy it first; move it into a shared folder only once two pieces actually use the same code.

## Adding a piece

1. Make `pieces/<name>/` with an `index.html` that loads its own `main.js`. The build picks up every folder in `pieces/` by itself.
2. Put the plain track at `public/tracks/<track>.mp3` (or `.m4a`, which `afconvert` makes on a Mac) and load it from the piece as `'../../tracks/<track>.mp3'`.
3. Encrypt it into `tracks/` (below) and commit the `.enc` file.
4. Add the piece to the list in `index.html` and to the table above.
