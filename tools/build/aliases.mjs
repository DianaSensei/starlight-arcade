import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = (name) => path.join(repoRoot, 'packages', name, 'src');

/** Workspace package aliases, same mapping as tsconfig `paths` and vitest.config.ts. */
export function starlightAliases() {
  return [
    { find: /^@starlight\/(party-sim|party-net)$/, replacement: (_m, p) => path.join(pkg(p), 'index.ts') },
    { find: /^@starlight\/render-babylon\//, replacement: (_m, p) => pkg('render-babylon') + '/' },
  ];
}
