import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');

test('extension : manifeste valide et icônes présentes', () => {
  const m = JSON.parse(lire('extension/manifest.json'));
  assert.equal(m.manifest_version, 3);
  for (const chemin of Object.values(m.icons)) assert.ok(existsSync(new URL(`../extension/${chemin}`, import.meta.url)), chemin);
  assert.ok(existsSync(new URL(`../extension/${m.background.service_worker}`, import.meta.url)));
});

test('extension : même lecture de page que le favori', () => {
  assert.equal(lire('extension/extraction.js'), lire('site/js/extraction.js'),
    'extension/extraction.js doit être une copie de site/js/extraction.js : cp site/js/extraction.js extension/');
});
