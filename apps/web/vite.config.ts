import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { starlightAliases } from '../../tools/build/aliases.mjs';

const dir = import.meta.dirname;

/**
 * Dev only: `?record=<game>` in the page films a few seconds of a game with computer players and posts the clip here, to
 * be shown on the game's card in the launcher. Only the known names are accepted, at most 8 MB, into public/previews.
 */
function previewSaver(): Plugin {
  return {
    name: 'party-preview-saver',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__preview', (req, res) => {
        const game = (req.url ?? '').replace(/^\//, '').replace(/\?.*$/, '');
        if (req.method !== 'POST' || !/^(collapse|stars|bomb|soccer|sweep|paint)$/.test(game)) {
          res.statusCode = 400;
          return void res.end('bad request');
        }
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > 8_000_000) {
            res.statusCode = 413;
            res.end('too big');
            req.destroy();
          } else chunks.push(c);
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          const out = path.join(dir, 'public', 'previews');
          mkdirSync(out, { recursive: true });
          writeFileSync(path.join(out, `${game}.webm`), Buffer.concat(chunks));
          res.end('saved');
        });
      });
    },
  };
}

export default defineConfig({
  root: dir,
  plugins: [previewSaver()],
  resolve: { alias: starlightAliases() },
  server: { host: true },
  build: { outDir: path.join(dir, 'dist'), emptyOutDir: true, target: 'es2022' },
});
