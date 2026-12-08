import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * 开发期截图落盘：?play 下的 __xj.shot(set, name) 把当前画面 POST 到这里，
 * 写成 docs/art/shots/<set>/<name>.webp。只在 npm run dev 下存在，不进构建。
 * 用途见 docs/ART.md「基准截图」。
 */
function devShots(): Plugin {
  const safe = /^[\w.-]+$/;
  return {
    name: 'xj-dev-shots',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__shot', (req, res) => {
        const url = new URL(req.url ?? '', 'http://x');
        const set = url.searchParams.get('set') ?? '';
        const name = url.searchParams.get('name') ?? '';
        if (req.method !== 'POST' || !safe.test(set) || !safe.test(name)) {
          res.statusCode = 400;
          res.end('bad request');
          return;
        }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const file = join(server.config.root, 'docs/art/shots', set, `${name}.webp`);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, Buffer.concat(chunks));
          res.end(file.slice(server.config.root.length + 1));
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [devShots()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
