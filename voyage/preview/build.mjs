// Builds preview/index.html: a stand-alone page that runs the real module code (main.js + words.json)
// against a mock of Voyage+'s VP object and a mock Voyage game screen. Not part of the module package.
// Run: node voyage/preview/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const mod = join(here, '..', 'wampus1.forestAmbience');
const manifest = JSON.parse(readFileSync(join(mod, 'module.json'), 'utf8'));
const main = readFileSync(join(mod, 'main.js'), 'utf8');
const words = readFileSync(join(mod, 'words.json'), 'utf8');
const shell = readFileSync(join(here, 'shell.html'), 'utf8');
const files = {};
for (const f of manifest.files) if (f !== manifest.entry && f !== 'words.json') files[f] = readFileSync(join(mod, f), 'utf8');

const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
const out = shell
  .replace('/*MANIFEST*/', () => safe(JSON.stringify(manifest)))
  .replace('/*WORDS*/', () => safe(JSON.stringify(words)))
  .replace('/*FILES*/', () => safe(JSON.stringify(files)))
  .replace('/*MAIN*/', () => safe(main));
writeFileSync(join(here, 'index.html'), out);
console.log('wrote preview/index.html (' + out.length + ' chars), module ' + manifest.id + ' ' + manifest.version);
