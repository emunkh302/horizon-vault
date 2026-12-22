import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Same artwork as src/components/BrandMark.tsx. Keep both in sync.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#13233A"/>
      <stop offset="1" stop-color="#060D18"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#CCFBF1"/>
      <stop offset="0.55" stop-color="#5EEAD4"/>
      <stop offset="1" stop-color="#14B8A6"/>
    </linearGradient>
  </defs>
  <rect width="100" height="100" rx="24" fill="url(#bg)"/>
  <circle cx="50" cy="44" r="34" fill="#2DD4BF" opacity="0.08"/>
  <path d="M25 58 A25 25 0 0 1 75 58 Z" fill="url(#sun)"/>
  <circle cx="50" cy="41" r="5.2" fill="#0B1624"/>
  <path d="M48.5 43 L46.6 52.5 H53.4 L51.5 43 Z" fill="#0B1624"/>
  <line x1="17" y1="62" x2="83" y2="62" stroke="#CCFBF1" stroke-width="3.6" stroke-linecap="round"/>
  <line x1="29" y1="72" x2="71" y2="72" stroke="#5EEAD4" stroke-opacity="0.55" stroke-width="3.6" stroke-linecap="round"/>
  <line x1="40" y1="81" x2="60" y2="81" stroke="#2DD4BF" stroke-opacity="0.32" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;

for (const [relativePath, width] of [
  ['assets/icon.png', 1024],
  ['assets/favicon.png', 64],
]) {
  const target = resolve(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  const rendered = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render();
  writeFileSync(target, rendered.asPng());
  console.log(`wrote ${relativePath} (${rendered.width}x${rendered.height})`);
}
