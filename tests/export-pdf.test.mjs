import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerPdf, STYLE_ORIGINAL } from '../site/js/export-pdf.js';
import { syllabes } from '../site/js/syllabes.js';
import { decouperMots } from '../site/js/texte.js';

// Les bibliothèques sont chargées comme dans le navigateur (elles s'installent sur « self »).
globalThis.self = globalThis;
await import('../site/vendor/pdf-lib/pdf-lib.min.js');
await import('../site/vendor/pdf-lib/fontkit.umd.min.js');
const { PDFLib, fontkit } = globalThis;
const deps = {
  PDFLib, fontkit, syllabes, decouperMots,
  lireFichier: async (nom) => readFileSync(new URL(`../site/fonts/pdf/${nom}.ttf`, import.meta.url)),
};
// Petite image PNG fabriquée sur place (1 × 1 pixel bleu).
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const STYLE = { police: 'atkinson', taille: 15, interligne: 2, mots: 0.15, lettres: 0.02, syllabes: true };
const phrase = 'La photosynthèse transforme l’énergie lumineuse en énergie chimique, dans les chloroplastes.';
const blocs = [
  { type: 'titre', texte: 'Chapitre 1 : la photosynthèse' },
  ...Array.from({ length: 40 }, (_, i) => ({ type: 'para', lignes: [[{ t: `${i + 1}. ${phrase}` }], [{ t: 'Un terme ' }, { t: 'important', g: 1 }, { t: ' et ' }, { t: 'en italique', i: 1 }, { t: ', ' }, { t: 'du code', c: 1 }, { t: ', ' }, { t: 'un lien', l: 1 }, { t: '.' }]] })),
  { type: 'para', puce: true, lignes: [[{ t: '• x ≤ 3, π ≈ 3,14 et 😀 : https://exemple.fr/une-adresse-vraiment-tres-longue-qui-ne-tient-pas-sur-une-seule-ligne-de-la-page' }]] },
  { type: 'titre', niveau: 1, texte: 'Grand titre' },
  { type: 'titre', niveau: 3, texte: 'Petit titre' },
  { type: 'para', puce: true, niveau: 1, lignes: [[{ t: '• sous-élément de liste' }]] },
  { type: 'para', encadre: true, lignes: [[{ t: 'Astuce :', g: 1 }, { t: ' ' + phrase }]] },
  { type: 'para', encadre: true, lignes: [[{ t: phrase }]] },
  { type: 'image', texte: 'Un schéma', octets: PNG, format: 'png', largeur: 640 },
  { type: 'image', texte: 'Image introuvable' },
  { type: 'tableau', entete: true, lignes: [['Projet', 'Coût', 'Gain'], ['Agent de support', '120 k€', '300 k€'], ['Détection de fraude avec une description très longue qui doit passer à la ligne dans la cellule', '200 k€', '650 k€']] },
  { type: 'code', texte: 'def f(x):\n\treturn x ** 2  # carré ' + 'y'.repeat(200) },
  { type: 'para', note: 'Texte original (pas encore reformulé)', lignes: [[{ t: phrase }]] },
];

for (const [nom, style] of [['Atkinson', STYLE], ['Lexend', { ...STYLE, police: 'lexend' }], ['Andika', { ...STYLE, police: 'andika' }], ['Verdana', { ...STYLE, police: 'verdana' }], ['original', STYLE_ORIGINAL]]) {
  test(`PDF ${nom} : un vrai fichier de plusieurs pages`, async () => {
    const octets = await creerPdf(deps, { titre: 'La photosynthèse', sousTitre: 'Version aérée · Déclic', blocs, style });
    assert.equal(Buffer.from(octets.slice(0, 5)).toString(), '%PDF-');
    const relu = await PDFLib.PDFDocument.load(octets);
    assert.ok(relu.getPageCount() >= (nom === 'original' ? 1 : 3));
    assert.equal(relu.getTitle(), 'La photosynthèse');
  });
}
