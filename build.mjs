import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const r = await build({ entryPoints: ['src/main.ts'], bundle: true, minify: process.argv.includes('--min'), format: 'iife', target: 'es2020', write: false });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// node build.mjs --label="Preview 3" says on the menu which build it is, for telling previews apart
const label = process.argv.find((a) => a.startsWith('--label='))?.slice(8) ?? '';
// the tab icon goes inside the page, so it works offline; src/icon.svg is the drawing, and
// src/icon-32.png is the same drawing for browsers that take no SVG icons
const icon = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const html = readFileSync('src/index.html', 'utf8')
  .replace('__ICON_PNG__', () => icon('src/icon-32.png', 'image/png'))
  .replace('__ICON_SVG__', () => icon('src/icon.svg', 'image/svg+xml'))
  .replace('__BUILD__', () => label).replace('__SCRIPT__', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
// GitHub Pages serves the repo root, so keep a built copy there
if (!label) writeFileSync('index.html', html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
