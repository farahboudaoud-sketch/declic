// Création du PDF directement dans le navigateur (bibliothèque pdf-lib), sans passer
// par la fenêtre d'impression : le fichier se télécharge tout de suite.
// La mise en forme du cours d'origine est reprise : niveaux de titres, gras, italique,
// code, liens, listes imbriquées, encadrés, images et tableaux.
// Les dépendances sont passées en paramètre pour que le même code tourne dans les tests.

const MM = 72 / 25.4;
const PAGE = [595.28, 841.89]; // A4 en points
const MARGE = 18 * MM;
const BAS = 20 * MM; // marge du bas (numéro de page)

const hex = (rgb, c) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);

// Thème « declic » (versions aérée et reformulée) et thème « sobre » (texte original, proche du cours d'origine).
const THEMES = {
  declic: { texte: '#1C2733', titre: '#0C447C', syl: '#B4400F', doux: '#5C6670', lien: '#185FA5', accent: '#EF9F27', fondCode: '#EEF2F6', encadre: '#E9F2FC', barre: '#378ADD', bordure: '#B5D4F4', entete: '#E6F1FB' },
  sobre: { texte: '#111827', titre: '#111827', syl: '#B4400F', doux: '#6B7280', lien: '#6B7280', accent: '#E5E7EB', fondCode: '#F3F4F6', encadre: '#EEF2FF', barre: '#6366F1', bordure: '#D1D5DB', entete: '#F3F4F6' },
};

// Fichiers TTF (dossier fonts/pdf) : [normal, gras].
export const POLICES_PDF = {
  atkinson: ['atkinson-hyperlegible-latin-400-normal', 'atkinson-hyperlegible-latin-700-normal'],
  lexend: ['lexend-latin-400-normal', 'lexend-latin-500-normal'],
  andika: ['andika-latin-400-normal', 'andika-latin-700-normal'],
};

// Style de la version originale : le texte tel quel, sans réglages de lecture.
export const STYLE_ORIGINAL = { police: 'helvetica', taille: 11.5, interligne: 1.55, mots: 0, lettres: 0, syllabes: false, theme: 'sobre' };

const TAILLE_TITRE = { 1: 1.75, 2: 1.4, 3: 1.18, 4: 1.05 };

/**
 * @param deps { PDFLib, fontkit, lireFichier(nom) → octets, syllabes(mot) → string[], decouperMots(texte) → [{type, texte}] }
 * @param opts {
 *   titre, sousTitre,
 *   blocs: [
 *     { type: 'titre', texte, niveau? }
 *     { type: 'para', lignes: [[{ t, g?, i?, c?, l? }]], puce?, niveau?, encadre?, note? }
 *     { type: 'code', texte }
 *     { type: 'image', octets?, format? ('png' | 'jpg'), largeur?, hauteur?, texte? }
 *     { type: 'tableau', lignes: [[texte]], entete? }
 *   ],
 *   style: { police, taille (pt), interligne, mots (em), lettres (em), syllabes, theme? }
 * }
 * @returns Uint8Array (le fichier PDF)
 */
export async function creerPdf(deps, { titre, sousTitre, blocs, style }) {
  const { PDFLib, fontkit, lireFichier, syllabes, decouperMots } = deps;
  const { PDFDocument, StandardFonts, rgb, setCharacterSpacing } = PDFLib;
  const sobre = style.theme === 'sobre';
  const C = Object.fromEntries(Object.entries(THEMES[sobre ? 'sobre' : 'declic']).map(([k, v]) => [k, hex(rgb, v)]));

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(titre || 'Cours');
  pdf.setCreator('Déclic');
  pdf.setProducer('Déclic');
  pdf.setLanguage('fr-FR');

  const perso = async (nom) => pdf.embedFont(await lireFichier(nom), { subset: true });
  const standard = (nom) => pdf.embedFont(StandardFonts[nom]);
  const [helv, helvGras, helvItal, helvGrasItal, courier] = await Promise.all(
    ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique', 'Courier'].map(standard),
  );
  const [atk, atkGras] = await Promise.all(POLICES_PDF.atkinson.map(perso));
  let normal = helv;
  let gras = helvGras;
  if (style.police === 'atkinson') [normal, gras] = [atk, atkGras];
  else if (POLICES_PDF[style.police]) [normal, gras] = await Promise.all(POLICES_PDF[style.police].map(perso));
  const standardChoisi = normal === helv;

  // Police d'un morceau. L'italique n'est vrai que dans la version originale :
  // dans les versions adaptées, il est droit et souligné en pointillés (plus lisible).
  const policeDe = (p) => {
    if (p.c) return courier;
    if (p.i && standardChoisi) return p.g ? helvGrasItal : helvItal;
    return p.g ? gras : normal;
  };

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
      if (/\s/.test(ch)) { f = font; c = ' '; }
      if (!f) { f = font; c = contient(font, '?') ? '?' : ''; }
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

  // Largeur mesurée lettre par lettre : pdf-lib n'applique pas le crénage au dessin,
  // il ne faut donc pas en tenir compte dans la mesure (sinon les mots se chevauchent).
  const chasses = new Map();
  const chasse = (font, ch) => {
    if (!chasses.has(font)) chasses.set(font, new Map());
    const m = chasses.get(font);
    if (!m.has(ch)) m.set(ch, font.widthOfTextAtSize(ch, 1000) / 1000);
    return m.get(ch);
  };
  const mesure = (m, t) => [...m.s].reduce((w, ch) => w + chasse(m.font, ch), 0) * t;
  const largeur = (s, font, t, esp) => morceaux(s, font).reduce((w, m) => w + mesure(m, t), 0) + esp * [...s].length;
  const ecrire = (s, x, base, font, t, couleur, esp) => {
    for (const m of morceaux(s, font)) {
      page.drawText(m.s, { x, y: base, size: t, font: m.font, color: couleur });
      x += mesure(m, t) + esp * [...m.s].length;
    }
    return x;
  };
  // Texte sans espacement de lettres (en-tête, notes, code, tableaux, numéros de page).
  const sansEspace = (fn) => { page.pushOperators(setCharacterSpacing(0)); fn(); page.pushOperators(setCharacterSpacing(ls)); };

  // ---------------- Découpage en « boîtes » (mots avec leur ponctuation) ----------------
  const boites = (segments, couleurBase, forcerGras) => {
    const res = [];
    let boite = null;
    for (const seg of segments) {
      const style0 = { g: seg.g || forcerGras, i: seg.i, c: seg.c, l: seg.l };
      for (const partie of String(seg.t).split(/(\s+)/)) {
        if (!partie) continue;
        if (/^\s+$/.test(partie)) { boite = null; continue; }
        if (!boite) { boite = []; res.push(boite); }
        const couleur = seg.l && !sobre ? C.lien : couleurBase;
        for (const j of seg.c ? [{ type: 'autre', texte: partie }] : decouperMots(partie)) {
          if (j.type === 'mot' && style.syllabes) {
            syllabes(j.texte).forEach((sy, k) => boite.push({ ...style0, s: sy, couleur: k % 2 ? C.syl : couleur }));
          } else boite.push({ ...style0, s: j.texte, couleur });
        }
      }
    }
    return res;
  };
  const tailleDe = (p, t) => (p.c ? t * 0.9 : t);
  const largeurMorceau = (p, t) => largeur(p.s, policeDe(p), tailleDe(p, t), ls);
  const largeurBoite = (b, t) => b.reduce((w, p) => w + largeurMorceau(p, t), 0);

  // Coupe un mot trop long pour une ligne (adresse web…).
  const couper = (b, t, max) => {
    const lettres = b.flatMap((p) => [...p.s].map((s) => ({ ...p, s })));
    const res = [];
    let cur = [];
    for (const l of lettres) {
      if (cur.length && largeurBoite([...cur, l], t) > max) { res.push(cur); cur = []; }
      cur.push(l);
    }
    if (cur.length) res.push(cur);
    return res;
  };

  const espace = (t) => chasse(normal, ' ') * t + (style.mots || 0) * t + ls;

  // Écrit une suite de segments en passant à la ligne automatiquement.
  // cadre : { x, largeur, fond?, barre? } pour les retraits et les encadrés.
  const paragraphe = (segments, { t = taille, couleur = C.texte, interligne = style.interligne, forcerGras = false, x0 = MARGE, max = largeurUtile, encadre = false, suspendu = 0, debut = true } = {}) => {
    const lh = t * interligne;
    const esp = espace(t);
    const padding = encadre ? 10 : 0;
    const largeurTexte = max - 2 * padding - suspendu;
    const lignes = [];
    let ligne = [];
    let w = 0;
    for (const b0 of boites(segments, couleur, forcerGras)) {
      for (const b of largeurBoite(b0, t) > largeurTexte ? couper(b0, t, largeurTexte) : [b0]) {
        const lb = largeurBoite(b, t);
        if (ligne.length && w + esp + lb > largeurTexte) { lignes.push(ligne); ligne = []; w = 0; }
        w += (ligne.length ? esp : 0) + lb;
        ligne.push(b);
      }
    }
    if (ligne.length) lignes.push(ligne);
    lignes.forEach((l, nl) => {
      place(lh);
      if (encadre) {
        page.drawRectangle({ x: x0, y: y - lh, width: max, height: lh, color: C.encadre });
        page.drawRectangle({ x: x0, y: y - lh, width: 3, height: lh, color: C.barre });
      }
      const base = y - lh / 2 - t * 0.32;
      // Liste : les lignes suivantes s'alignent sous le texte, pas sous la puce.
      let x = x0 + padding + (debut && nl === 0 ? 0 : suspendu);
      l.forEach((b, nb) => {
        for (const p of b) {
          const tp = tailleDe(p, t);
          const wp = largeurMorceau(p, t);
          if (p.c) page.drawRectangle({ x: x - 1, y: base - tp * 0.28, width: wp + 2, height: tp * 1.2, color: C.fondCode });
          if (p.l) page.drawLine({ start: { x, y: base - t * 0.15 }, end: { x: x + wp, y: base - t * 0.15 }, thickness: t * 0.06, color: p.couleur });
          else if (p.i && !standardChoisi) page.drawLine({ start: { x, y: base - t * 0.17 }, end: { x: x + wp, y: base - t * 0.17 }, thickness: t * 0.05, color: C.doux, dashArray: [t * 0.12, t * 0.12] });
          x = ecrire(p.s, x, base, policeDe(p), tp, p.couleur, ls);
        }
        // Lien sur plusieurs mots : le soulignement continue sous l'espace.
        const dernier = b[b.length - 1];
        if (dernier?.l && l[nb + 1]?.[0]?.l) page.drawLine({ start: { x, y: base - t * 0.15 }, end: { x: x + esp, y: base - t * 0.15 }, thickness: t * 0.06, color: dernier.couleur });
        x += esp;
      });
      y -= lh;
    });
  };

  // Découpe un texte simple en lignes d'une largeur donnée (cellules de tableau).
  const lignesSimples = (texte, font, t, max) => {
    const res = [];
    let ligne = '';
    for (const mot of String(texte).split(/\s+/).filter(Boolean)) {
      const essai = ligne ? `${ligne} ${mot}` : mot;
      if (!ligne || largeur(essai, font, t, 0) <= max) { ligne = essai; continue; }
      res.push(ligne);
      ligne = mot;
    }
    if (ligne) res.push(ligne);
    // Mots trop longs : coupés lettre à lettre.
    return res.flatMap((l) => {
      if (largeur(l, font, t, 0) <= max) return [l];
      const morceauxLigne = [];
      let cur = '';
      for (const ch of l) {
        if (cur && largeur(cur + ch, font, t, 0) > max) { morceauxLigne.push(cur); cur = ''; }
        cur += ch;
      }
      if (cur) morceauxLigne.push(cur);
      return morceauxLigne;
    });
  };

  // ---------------- En-tête ----------------
  nouvellePage();
  sansEspace(() => {
    if (titre) {
      const t = sobre ? 24 : 20;
      for (const l of lignesSimples(titre, sobre ? helvGras : gras, t, largeurUtile)) {
        y -= t * 1.25;
        ecrire(l, MARGE, y, sobre ? helvGras : gras, t, C.titre, 0);
      }
      y -= 8;
    }
    if (sousTitre) { y -= 12; ecrire(sousTitre, MARGE, y, sobre ? helv : normal, 10, C.lien, 0); }
    y -= 10;
    page.drawLine({ start: { x: MARGE, y }, end: { x: PAGE[0] - MARGE, y }, thickness: sobre ? 0.75 : 1.5, color: C.accent });
    y -= 16;
  });

  // ---------------- Contenu ----------------
  let premier = true;
  let precedent = null;
  for (const [k, bloc] of blocs.entries()) {
    if (bloc.type === 'titre') {
      const t = taille * (TAILLE_TITRE[bloc.niveau] || TAILLE_TITRE[2]);
      if (!premier) y -= taille * (bloc.niveau <= 2 ? 1.1 : 0.7);
      place(t * 1.4 + taille * style.interligne * 2); // le titre ne reste pas seul en bas de page
      paragraphe([{ t: bloc.texte }], { t, couleur: C.titre, interligne: 1.4, forcerGras: true });
      y -= taille * 0.3;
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
        page.drawRectangle({ x: MARGE, y: y - lh, width: largeurUtile, height: lh, color: C.fondCode });
        sansEspace(() => ecrire(l, MARGE + 8, y - lh / 2 - t * 0.3, courier, t, C.texte, 0));
        y -= lh;
      }
      y -= taille * 0.9;
    } else if (bloc.type === 'image') {
      const legende = bloc.texte ? Math.max(8, taille * 0.6) : 0;
      if (bloc.octets) {
        const img = bloc.format === 'jpg' ? await pdf.embedJpg(bloc.octets) : await pdf.embedPng(bloc.octets);
        let w = Math.min(largeurUtile, (bloc.largeur || img.width) * 0.75);
        let h = w * (img.height / img.width);
        const hMax = (PAGE[1] - MARGE - BAS) * 0.6;
        if (h > hMax) { w *= hMax / h; h = hMax; }
        y -= 4;
        place(h + legende * 2);
        page.drawImage(img, { x: MARGE + (largeurUtile - w) / 2, y: y - h, width: w, height: h });
        y -= h;
      } else {
        const h = taille * 2.4;
        place(h + legende * 2);
        page.drawRectangle({ x: MARGE, y: y - h, width: largeurUtile, height: h, color: C.fondCode });
        sansEspace(() => ecrire('Image non disponible', MARGE + 10, y - h / 2 - 4, sobre ? helv : normal, 10, C.doux, 0));
        y -= h;
      }
      if (legende) {
        sansEspace(() => {
          for (const l of lignesSimples(bloc.texte, sobre ? helv : normal, legende, largeurUtile)) {
            y -= legende * 1.4;
            const wl = largeur(l, sobre ? helv : normal, legende, 0);
            ecrire(l, MARGE + (largeurUtile - wl) / 2, y, sobre ? helv : normal, legende, C.doux, 0);
          }
        });
      }
      y -= taille * 1.1;
    } else if (bloc.type === 'tableau') {
      const t = sobre ? 9.5 : Math.max(8, taille * 0.8);
      const lh = t * 1.35;
      const pad = 4;
      const fontT = sobre ? helv : normal;
      const fontTG = sobre ? helvGras : gras;
      const nCol = Math.max(...bloc.lignes.map((l) => l.length));
      // Largeur des colonnes : selon le texte le plus long, bornée.
      const besoin = Array.from({ length: nCol }, (_, k) => Math.min(220, Math.max(40, ...bloc.lignes.map((l) => largeur(l[k] || '', fontT, t, 0) + 2 * pad))));
      const total = besoin.reduce((a, b) => a + b, 0);
      const largeurs = besoin.map((b) => (total > largeurUtile ? (b * largeurUtile) / total : b));
      y -= 4;
      sansEspace(() => {
        bloc.lignes.forEach((ligne, r) => {
          const enTete = r === 0 && bloc.entete;
          const contenus = largeurs.map((wc, k) => lignesSimples(ligne[k] || '', enTete ? fontTG : fontT, t, wc - 2 * pad));
          const h = Math.max(1, ...contenus.map((c) => c.length)) * lh + 2 * pad;
          if (y - h < BAS) { nouvellePage(); page.pushOperators(setCharacterSpacing(0)); }
          let x = MARGE;
          contenus.forEach((c, k) => {
            page.drawRectangle({ x, y: y - h, width: largeurs[k], height: h, borderColor: C.bordure, borderWidth: 0.6, color: enTete ? C.entete : undefined });
            c.forEach((l, n) => ecrire(l, x + pad, y - pad - (n + 1) * lh + t * 0.3, enTete ? fontTG : fontT, t, enTete ? C.titre : C.texte, 0));
            x += largeurs[k];
          });
          y -= h;
        });
      });
      y -= taille * 0.9;
    } else {
      const retrait = (bloc.niveau || 0) * taille * 1.4;
      const ecart = taille * (bloc.puce ? 0.25 : 0.9) * (sobre ? 0.7 : 1);
      const suivant = blocs[k + 1];
      const fondEncadre = (h) => {
        page.drawRectangle({ x: MARGE + retrait, y: y - h, width: largeurUtile - retrait, height: h, color: C.encadre });
        page.drawRectangle({ x: MARGE + retrait, y: y - h, width: 3, height: h, color: C.barre });
        y -= h;
      };
      if (bloc.encadre && !precedent?.encadre) { place(8 + taille * style.interligne); fondEncadre(8); }
      if (bloc.note) {
        const t = Math.max(8, taille * 0.55);
        place(t * 1.6 + taille * style.interligne);
        y -= t * 1.4;
        sansEspace(() => ecrire(bloc.note, MARGE + retrait, y, sobre ? helv : normal, t, C.doux, 0));
        y -= t * 0.4;
      }
      const suspendu = bloc.puce ? largeur('• ', normal, taille, ls) + (style.mots || 0) * taille : 0;
      (bloc.lignes || []).forEach((l, n) => {
        paragraphe(l, { x0: MARGE + retrait, max: largeurUtile - retrait, encadre: bloc.encadre, suspendu, debut: n === 0 });
      });
      if (bloc.encadre && suivant?.encadre && suivant.type === 'para' && (suivant.niveau || 0) === (bloc.niveau || 0)) {
        if (y - ecart >= BAS) fondEncadre(ecart);
      } else {
        if (bloc.encadre && y - 8 >= BAS) fondEncadre(8);
        y -= ecart;
      }
    }
    premier = false;
    precedent = bloc;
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
