import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
// node examples/farm/build.mjs writes dist/farm.html, one file that runs by itself
const r = await build({ entryPoints: ['examples/farm/page.ts'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false });
const html = readFileSync('examples/farm/index.html', 'utf8').replace('__SCRIPT__', () => r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/farm.html', html);
console.log('dist/farm.html', (html.length / 1024).toFixed(0) + ' KB');
