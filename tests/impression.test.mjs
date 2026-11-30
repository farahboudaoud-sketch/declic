import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titreFichierPdf } from '../site/js/impression.js';

test('nom du PDF selon la version', () => {
  assert.equal(titreFichierPdf('La photosynthèse', 'adaptation'), 'La photosynthèse - aéré (Déclic)');
  assert.equal(titreFichierPdf('La photosynthèse', 'reformulation'), 'La photosynthèse - reformulé (Déclic)');
  assert.equal(titreFichierPdf('La photosynthèse', 'original'), 'La photosynthèse - original (Déclic)');
});

test('nom du PDF sans caractères interdits dans un nom de fichier', () => {
  assert.equal(titreFichierPdf('Chap. 1 : les "fractions" / exos?', 'adaptation'), 'Chap. 1 les fractions exos - aéré (Déclic)');
  assert.equal(titreFichierPdf('   ', 'adaptation'), 'Cours - aéré (Déclic)');
  assert.ok(titreFichierPdf('a'.repeat(300), 'adaptation').length < 130);
});
