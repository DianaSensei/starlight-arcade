import { defineConfig } from 'vitest/config';
import path from 'node:path';

const pkg = (name: string) => path.resolve(import.meta.dirname, 'packages', name, 'src');

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@starlight\/(party-sim|party-net)$/, replacement: (_m: string, p: string) => path.join(pkg(p), 'index.ts') },
      { find: /^@starlight\/render-babylon\//, replacement: pkg('render-babylon') + '/' },
    ],
  },
  test: {
    globals: true,
    projects: [
      { extends: true, test: { name: 'web', environment: 'jsdom', include: ['packages/**/*.test.ts', 'apps/web/**/*.test.ts', 'tools/**/*.test.ts'] } },
      { extends: true, test: { name: 'server', environment: 'node', include: ['apps/server/**/*.test.ts'] } },
    ],
  },
});
