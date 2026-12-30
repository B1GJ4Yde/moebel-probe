// Packt alles in eine einzige index.html, die ohne Server-Setup überall läuft.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
writeFileSync('index.html', readFileSync('src/index.html', 'utf8').replace('<!--APP-->', () => `<script>${js}</script>`));
