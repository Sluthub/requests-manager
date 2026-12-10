import { copyFileSync, globSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const assets = [
  ['server/templates', '**/*.{html,pug}', 'dist/templates'],
  ['server/i18n/locale', '*.json', 'dist/i18n/locale'],
];

for (const [source, pattern, destination] of assets) {
  const sourceDirectory = join(root, source);
  for (const match of globSync(pattern, { cwd: sourceDirectory })) {
    const input = join(sourceDirectory, match);
    if (!statSync(input).isFile()) continue;

    const output = join(root, destination, match);
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(input, output);
  }
}
