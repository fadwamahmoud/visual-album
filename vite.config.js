import { defineConfig } from 'vite';
import { readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

// every folder in pieces/ is a page of its own, and a reel.html beside its index.html is its 9:16 version; adding a piece needs no change here
const pages = readdirSync('pieces').flatMap(p => [['', 'index.html'], ['-reel', 'reel.html']]
  .filter(([, file]) => existsSync(resolve('pieces', p, file))).map(([tag, file]) => [p + tag, resolve('pieces', p, file)]));

// while developing, reel.html?render=full or promo sends its frames here (render.js), and render.swift encodes them with the plain
// track into renders/. macOS only; only from this machine, as the dev server listens on localhost
function renderReel() {
  const SCRIPT = resolve('pieces/land-and-mountains/render.swift'), BIN = resolve('node_modules/.cache/render-reel/encode');
  const TRACK = resolve('public/tracks/blink-and-you-will.wav'), OUT = resolve('renders');
  let job = null;
  return {
    name: 'render-reel', apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__render', (req, res) => {
        const url = new URL(req.url, 'http://localhost'), q = Object.fromEntries(url.searchParams);
        const reply = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
        if (req.method !== 'POST') return reply(405, {error: 'POST only'});
        if (url.pathname === '/start') {
          const numbers = ['from', 'to', 'fps', 'fade'].map(k => Number(q[k]));
          if (!['full', 'promo'].includes(q.name) || !numbers.every(Number.isFinite)) return reply(400, {error: 'bad cut'});
          if (!existsSync(TRACK)) return reply(500, {error: `no plain track at ${TRACK}`});
          if (!existsSync(BIN) || statSync(BIN).mtimeMs < statSync(SCRIPT).mtimeMs) { // built once, as the interpreter can't run it
            mkdirSync(resolve(BIN, '..'), {recursive: true});
            execFileSync('swiftc', ['-O', SCRIPT, '-o', BIN], {stdio: 'inherit'});
          }
          mkdirSync(OUT, {recursive: true});
          const out = resolve(OUT, `land-and-mountains-reel-${q.name}.mp4`);
          job?.kill();
          job = spawn(BIN, [out, TRACK, ...numbers.map(String)], {stdio: ['pipe', 'inherit', 'inherit']});
          job.done = new Promise(r => job.on('close', r));
          return reply(200, {out});
        }
        if (!job) return reply(409, {error: 'not started'});
        if (url.pathname === '/frame') { req.pipe(job.stdin, {end: false}); req.on('end', () => reply(200, {})); return; }
        if (url.pathname === '/end') { const done = job; job = null; done.stdin.end(); done.done.then(code => reply(code ? 500 : 200, {code, out: done.spawnargs[1]})); return; }
        reply(404, {error: 'no such step'});
      });
    },
  };
}

export default defineConfig({
  base: './', // relative paths, so the built site runs from any folder or host path
  plugins: [renderReel()],
  build: {
    chunkSizeWarningLimit: 700, // three.js alone is ~550 kB minified (140 kB gzipped)
    rolldownOptions: { input: { album: resolve('index.html'), ...Object.fromEntries(pages) } },
  },
});
