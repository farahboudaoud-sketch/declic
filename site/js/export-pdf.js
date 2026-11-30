// Création du PDF directement dans le navigateur (bibliothèque pdf-lib), sans passer
// par la fenêtre d'impression : le fichier se télécharge tout de suite.
// Les dépendances sont passées en paramètre pour que le même code tourne dans les tests.

const MM = 72 / 25.4;
const PAGE = [595.28, 841.89]; // A4 en points
const MARGE = 18 * MM;
const BAS = 20 * MM; // marge du bas (numéro de page)

const hex = (rgb, c) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);
const COULEURS = { texte: '#1C2733', titre: '#0C447C', syl: '#B4400F', doux: '#5C6670', lien: '#185FA5', accent: '#EF9F27', code: '#EEF2F6' };

// Fichiers TTF (dossier fonts/pdf) : [normal, gras].
export const POLICES_PDF = {
  atkinson: ['atkinson-hyperlegible-latin-400-normal', 'atkinson-hyperlegible-latin-700-normal'],
  lexend: ['lexend-latin-400-normal', 'lexend-latin-500-normal'],
  andika: ['andika-latin-400-normal', 'andika-latin-700-normal'],
};

// Style de la version originale : le texte tel quel, sans réglages de lecture.
export const STYLE_ORIGINAL = { police: 'helvetica', taille: 11.5, interligne: 1.45, mots: 0, lettres: 0, syllabes: false };

/**
 * @param deps { PDFLib, fontkit, lireFichier(nom) → Uint8Array|ArrayBuffer, syllabes(mot) → string[], decouperMots(texte) → [{type, texte}] }
 * @param opts {
 *   titre, sousTitre,
 *   blocs: [{ type: 'titre', texte } | { type: 'code', texte } | { type: 'para', puce?, note?, lignes: [[{ t, gras? }]] }],
 *   style: { police, taille (pt), interligne, mots (em), lettres (em), syllabes }
 * }
 * @returns Uint8Array (le fichier PDF)
 */
export async function creerPdf(deps, { titre, sousTitre, blocs, style }) {
  const { PDFLib, fontkit, lireFichier, syllabes, decouperMots } = deps;
  const { PDFDocument, StandardFonts, rgb, setCharacterSpacing } = PDFLib;
  const C = Object.fromEntries(Object.entries(COULEURS).map(([k, v]) => [k, hex(rgb, v)]));

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(titre || 'Cours');
  pdf.setCreator('Déclic');
  pdf.setProducer('Déclic');
  pdf.setLanguage('fr-FR');

  const perso = async (nom) => pdf.embedFont(await lireFichier(nom), { subset: true });
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const helvGras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const courier = await pdf.embedFont(StandardFonts.Courier);
  const [atk, atkGras] = await Promise.all(POLICES_PDF.atkinson.map(perso));
  let normal = helv;
  let gras = helvGras;
  if (style.police === 'atkinson') [normal, gras] = [atk, atkGras];
  else if (POLICES_PDF[style.police]) [normal, gras] = await Promise.all(POLICES_PDF[style.police].map(perso));

  // Caractères absents d'une police : on essaie la suivante, sinon « ? ».
  const jeux = new Map();
  const contient = (font, ch) => {
    if (!jeux.has(font)) jeux.set(font, new Set(font.getCharacterSet()));
    return jeux.get(font).has(ch.codePointAt(0));
  };
  const SECOURS = [atk, helv];
  const morceaux = (texte, font) => {
    const res = [];
    for (const ch of texte) {
      let f = [font, ...SECOURS].find((p) => contient(p, ch));
      let c = ch;
      if (!f) { f = font; c = contient(font, '?') ? '?' : ''; }
      if (/\s/.test(ch)) { f = font; c = ' '; }
      const dernier = res[res.length - 1];
      if (dernier && dernier.font === f) dernier.s += c;
      else if (c) res.push({ s: c, font: f });
    }
    return res;
  };

  const taille = style.taille;
  const ls = (style.lettres || 0) * taille;
  const largeurUtile = PAGE[0] - 2 * MARGE;

  // ---------------- Pages ----------------
  let page = null;
  let y = 0;
  const pages = [];
  const nouvellePage = () => {
    page = pdf.addPage(PAGE);
    pages.push(page);
    page.pushOperators(setCharacterSpacing(ls));
    y = PAGE[1] - MARGE;
  };
  const place = (h) => { if (y - h < BAS) nouvellePage(); };

  const largeur = (s, font, t, esp) => morceaux(s, font).reduce((w, m) => w + m.font.widthOfTextAtSize(m.s, t), 0) + esp * [...s].length;
  const ecrire = (s, x, base, font, t, couleur, esp) => {
    for (const m of morceaux(s, font)) {
      page.drawText(m.s, { x, y: base, size: t, font: m.font, color: couleur });
      x += m.font.widthOfTextAtSize(m.s, t) + esp * [...m.s].length;
    }
    return x;
  };
  // Texte sans espacement de lettres (en-tête, notes, code, numéros de page).
  const sansEspace = (fn) => { page.pushOperators(setCharacterSpacing(0)); fn(); page.pushOperators(setCharacterSpacing(ls)); };

  // ---------------- Découpage en « boîtes » (mots avec leur ponctuation) ----------------
  const boites = (segments, couleurBase) => {
    const res = [];
    let boite = null;
    for (const seg of segments) {
      for (const partie of String(seg.t).split(/(\s+)/)) {
        if (!partie) continue;
        if (/^\s+$/.test(partie)) { boite = null; continue; }
        if (!boite) { boite = []; res.push(boite); }
        for (const j of decouperMots(partie)) {
          if (j.type === 'mot' && style.syllabes) {
            syllabes(j.texte).forEach((sy, k) => boite.push({ s: sy, gras: seg.gras, couleur: k % 2 ? C.syl : couleurBase }));
          } else boite.push({ s: j.texte, gras: seg.gras, couleur: couleurBase });
        }
      }
    }
    return res;
  };
  const largeurBoite = (b, t) => b.reduce((w, p) => w + largeur(p.s, p.gras ? gras : normal, t, ls), 0);

  // Coupe un mot trop long pour une ligne (adresse web…).
  const couper = (b, t) => {
    const lettres = b.flatMap((p) => [...p.s].map((s) => ({ ...p, s })));
    const res = [];
    let cur = [];
    for (const l of lettres) {
      if (cur.length && largeurBoite([...cur, l], t) > largeurUtile) { res.push(cur); cur = []; }
      cur.push(l);
    }
    if (cur.length) res.push(cur);
    return res;
  };

  const espace = (t) => normal.widthOfTextAtSize(' ', t) + (style.mots || 0) * t + ls;

  // Écrit une suite de segments en passant à la ligne automatiquement.
  const paragraphe = (segments, { t = taille, couleur = C.texte, interligne = style.interligne } = {}) => {
    const lh = t * interligne;
    const esp = espace(t);
    const lignes = [];
    let ligne = [];
    let w = 0;
    for (const b0 of boites(segments, couleur)) {
      for (const b of largeurBoite(b0, t) > largeurUtile ? couper(b0, t) : [b0]) {
        const lb = largeurBoite(b, t);
        if (ligne.length && w + esp + lb > largeurUtile) { lignes.push(ligne); ligne = []; w = 0; }
        w += (ligne.length ? esp : 0) + lb;
        ligne.push(b);
      }
    }
    if (ligne.length) lignes.push(ligne);
    for (const l of lignes) {
      place(lh);
      const base = y - lh / 2 - t * 0.32;
      let x = MARGE;
      for (const b of l) {
        for (const p of b) x = ecrire(p.s, x, base, p.gras ? gras : normal, t, p.couleur, ls);
        x += esp;
      }
      y -= lh;
    }
  };

  // ---------------- En-tête ----------------
  nouvellePage();
  sansEspace(() => {
    if (titre) {
      const t = 20;
      const mots = titre.split(/\s+/);
      let ligne = '';
      const lignes = [];
      for (const m of mots) {
        const essai = ligne ? `${ligne} ${m}` : m;
        if (ligne && largeur(essai, gras, t, 0) > largeurUtile) { lignes.push(ligne); ligne = m; } else ligne = essai;
      }
      if (ligne) lignes.push(ligne);
      for (const l of lignes) { y -= t * 1.25; ecrire(l, MARGE, y, gras, t, C.titre, 0); }
      y -= 8;
    }
    if (sousTitre) { y -= 12; ecrire(sousTitre, MARGE, y, normal, 10, C.lien, 0); }
    y -= 10;
    page.drawLine({ start: { x: MARGE, y }, end: { x: PAGE[0] - MARGE, y }, thickness: 1.5, color: C.accent });
    y -= 16;
  });

  // ---------------- Contenu ----------------
  let premier = true;
  for (const bloc of blocs) {
    if (bloc.type === 'titre') {
      const t = taille * 1.25;
      if (!premier) y -= taille * 0.9;
      place(t * 1.5 + taille * style.interligne * 2); // le titre ne reste pas seul en bas de page
      paragraphe([{ t: bloc.texte, gras: true }], { t, couleur: C.titre, interligne: 1.5 });
      y -= taille * 0.35;
    } else if (bloc.type === 'code') {
      const t = Math.max(7, taille * 0.78);
      const lh = t * 1.5;
      const largeurCar = courier.widthOfTextAtSize('m', t);
      const max = Math.max(10, Math.floor((largeurUtile - 16) / largeurCar));
      const lignes = String(bloc.texte).replace(/\t/g, '    ').split('\n')
        .flatMap((l) => (l.length ? l.match(new RegExp(`.{1,${max}}`, 'g')) : ['']));
      y -= 4;
      for (const l of lignes) {
        place(lh);
        page.drawRectangle({ x: MARGE, y: y - lh, width: largeurUtile, height: lh, color: C.code });
        sansEspace(() => ecrire(l, MARGE + 8, y - lh / 2 - t * 0.3, courier, t, C.texte, 0));
        y -= lh;
      }
      y -= taille * 0.9;
    } else {
      if (bloc.note) {
        const t = Math.max(8, taille * 0.55);
        place(t * 1.6 + taille * style.interligne);
        y -= t * 1.4;
        sansEspace(() => ecrire(bloc.note, MARGE, y, normal, t, C.doux, 0));
        y -= t * 0.4;
      }
      for (const l of bloc.lignes || []) paragraphe(l);
      y -= taille * (bloc.puce ? 0.25 : 0.9);
    }
    premier = false;
  }

  // ---------------- Numéros de page ----------------
  pages.forEach((p, i) => {
    page = p;
    sansEspace(() => {
      const s = `${i + 1} / ${pages.length}`;
      p.drawText(s, { x: (PAGE[0] - helv.widthOfTextAtSize(s, 9)) / 2, y: BAS / 2, size: 9, font: helv, color: C.doux });
    });
  });

  return pdf.save();
}
