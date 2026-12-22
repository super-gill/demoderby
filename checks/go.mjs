import { build } from 'esbuild';
import { mkdirSync } from 'fs';
// bundles a check and runs it: node checks/go.mjs <name> [arguments]
const [name, ...rest] = process.argv.slice(2);
mkdirSync('node_modules/.checks', { recursive: true });
const outfile = `node_modules/.checks/${name}.mjs`;
await build({ entryPoints: [`checks/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'warning' });
process.argv = [process.argv[0], outfile, ...rest];
await import(new URL(`../${outfile}`, import.meta.url));
