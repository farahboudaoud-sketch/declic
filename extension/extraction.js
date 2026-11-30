// Lecture du cours sur la page où l'élève est connecté (favori « Envoyer vers Déclic » et extension).
// Cette fonction est convertie en texte et exécutée sur la page du cours :
// elle ne doit utiliser que ses propres variables, et ne rien importer.
//
// Elle renvoie { donnees } ou { erreur }. donnees.blocs : liste de blocs dans l'ordre de la page :
//   { type: 'titre', niveau: 1-4, texte }
//   { type: 'para', texte, segments?, niveau? (retrait des listes), encadre? }
//      segments : [{ t, g (gras), i (italique), c (code), l (lien) }]
//   { type: 'code', texte } · { type: 'image', src, texte (description) } · { type: 'tableau', lignes: [[cellule]] }
export function extraireCours() {
  const EXCLUS = 'nav,header,footer,aside,button,form,script,style,noscript,svg,[aria-hidden="true"],[role="navigation"],[hidden]';
  const BLOCS = 'h1,h2,h3,h4,h5,h6,p,li,ul,ol,pre,table,blockquote,dd,dt,figcaption,figure,div,section,article,main,img,hr';
  const ENCADRE = /callout|admonition|alert|notice|tip|warning|hint|info-box|note/i;
  const propre = (t) => String(t || '').replace(/\s+/g, ' ');
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'contents') return true; // enveloppe invisible, mais son contenu s'affiche
    return el.getClientRects().length > 0 && cs.visibility !== 'hidden';
  };
  const exclu = (el) => el.matches(EXCLUS) || !visible(el);
  const blocs = [];
  let ombres = 0;
  // Enfants affichés d'un élément : contenu des composants isolés (shadow DOM) et des emplacements (slot) compris.
  const enfantsDe = (el) => {
    if (el.shadowRoot) { ombres += 1; return [...el.shadowRoot.children]; }
    if (el.tagName === 'SLOT') return el.assignedElements({ flatten: true });
    return [...el.children];
  };
  const noeudsDe = (el) => {
    if (el.shadowRoot) return [...el.shadowRoot.childNodes];
    if (el.tagName === 'SLOT') return el.assignedNodes({ flatten: true });
    return [...el.childNodes];
  };
  const ajouter = (b) => {
    if (b.type === 'para' || b.type === 'titre') {
      b.segments = (b.segments || []).filter((s) => s.t);
      // Espaces en trop aux bords et entre segments.
      if (b.segments.length) {
        b.segments[0].t = b.segments[0].t.replace(/^\s+/, '');
        const d = b.segments[b.segments.length - 1];
        d.t = d.t.replace(/\s+$/, '');
      }
      b.texte = b.segments.map((s) => s.t).join('').replace(/\s+/g, ' ').trim();
      if (b.texte.length < 1) return;
      if (b.type === 'titre' || !b.segments.some((s) => s.g || s.i || s.c || s.l)) delete b.segments;
    }
    blocs.push(b);
  };

  // Morceaux de texte d'un bloc, avec leur style (gras, italique, code, lien).
  const segmentsDe = (racineBloc, ignorer) => {
    const segs = [];
    const parcourir = (n, style) => {
      if (n.nodeType === 3) {
        const t = propre(n.nodeValue);
        if (!t) return;
        const d = segs[segs.length - 1];
        if (d && d.g === style.g && d.i === style.i && d.c === style.c && d.l === style.l) d.t += t;
        else segs.push({ t, ...style });
        return;
      }
      if (n.nodeType !== 1 || exclu(n) || (ignorer && ignorer(n))) return;
      if (n.tagName === 'BR') { segs.push({ t: ' ' }); return; }
      const cs = getComputedStyle(n);
      const s = { ...style };
      if (/^(B|STRONG)$/.test(n.tagName) || Number(cs.fontWeight) >= 600) s.g = 1;
      if (/^(I|EM)$/.test(n.tagName) || cs.fontStyle === 'italic') s.i = 1;
      if (/^(CODE|KBD|SAMP)$/.test(n.tagName)) s.c = 1;
      if (n.tagName === 'A' && n.getAttribute('href')) s.l = 1;
      for (const k of noeudsDe(n)) parcourir(k, s);
    };
    // Le style du bloc lui-même (titre en gras…) ne compte pas : seulement ce qui change à l'intérieur.
    const base = getComputedStyle(racineBloc);
    for (const k of noeudsDe(racineBloc)) parcourir(k, {});
    // Si tout le bloc est en gras parce que le bloc l'est, on n'en garde pas la trace.
    if (Number(base.fontWeight) >= 600) segs.forEach((x) => delete x.g);
    if (base.fontStyle === 'italic') segs.forEach((x) => delete x.i);
    return segs.map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v)));
  };

  const image = (img) => {
    const r = img.getBoundingClientRect();
    if (r.width < 48 || r.height < 32) return; // icônes, émojis, avatars
    const src = img.currentSrc || img.src;
    if (!/^https?:/.test(src) && !(/^data:image\//.test(src) && src.length < 300000)) return;
    ajouter({ type: 'image', src, texte: propre(img.alt || img.title || '').trim() });
  };

  const tableau = (t) => {
    const lignes = [...t.rows].map((r) => [...r.cells].map((c) => propre(c.innerText).trim())).filter((l) => l.some(Boolean));
    const entete = t.rows[0] && [...t.rows[0].cells].every((c) => c.tagName === 'TH');
    if (lignes.length) ajouter({ type: 'tableau', entete, lignes: lignes.slice(0, 200), texte: lignes.map((l) => l.join(' – ')).join('\n') });
  };

  const code = (pre) => {
    const t = String(pre.innerText || '').replace(/\s+$/, '');
    if (t.trim()) blocs.push({ type: 'code', texte: t });
  };

  const niveauListe = (el) => {
    let n = 0;
    for (let p = el.parentElement; p && p !== racine; p = p.parentElement) if (/^(UL|OL)$/.test(p.tagName)) n += 1;
    return Math.max(0, Math.min(4, n - 1));
  };
  const marqueListe = (li) => {
    const liste = li.parentElement;
    if (liste?.tagName === 'OL') {
      const rang = [...liste.children].filter((x) => x.tagName === 'LI').indexOf(li);
      return `${(Number(liste.getAttribute('start')) || 1) + rang}. `;
    }
    return '• ';
  };
  const dansEncadre = (el) => {
    for (let p = el; p && p !== racine; p = p.parentElement) {
      if (p.tagName === 'BLOCKQUOTE' || p.getAttribute('role') === 'note' || ENCADRE.test(typeof p.className === 'string' ? p.className : '')) return true;
    }
    return false;
  };
  const estBloc = (n) => n.nodeType === 1 && n.matches(BLOCS);
  const aTexteDirect = (el) => noeudsDe(el).some((k) => (k.nodeType === 3 && k.nodeValue.trim()) || (k.nodeType === 1 && !estBloc(k) && !exclu(k) && k.textContent.trim()));

  const parcourir = (el) => {
    for (const enfant of enfantsDe(el)) {
      if (exclu(enfant)) continue;
      const tag = enfant.tagName;
      if (/^H[1-6]$/.test(tag)) {
        ajouter({ type: 'titre', niveau: Math.min(4, Number(tag[1])), segments: segmentsDe(enfant) });
      } else if (tag === 'PRE') {
        code(enfant);
      } else if (tag === 'TABLE') {
        tableau(enfant);
      } else if (tag === 'IMG') {
        image(enfant);
      } else if (tag === 'HR') {
        // rien
      } else if (tag === 'LI') {
        const segs = segmentsDe(enfant, (n) => /^(UL|OL|PRE|TABLE|IMG)$/.test(n.tagName));
        if (segs.length) ajouter({ type: 'para', segments: [{ t: marqueListe(enfant) }, ...segs], niveau: niveauListe(enfant), encadre: dansEncadre(enfant) || undefined });
        // Listes imbriquées, code et images à l'intérieur de l'élément.
        for (const k of enfant.querySelectorAll('ul,ol,pre,table,img')) {
          if (k.parentElement.closest('li,ul,ol,pre,table') !== enfant || exclu(k)) continue;
          if (/^(UL|OL)$/.test(k.tagName)) parcourir(k);
          else if (k.tagName === 'PRE') code(k);
          else if (k.tagName === 'TABLE') tableau(k);
          else image(k);
        }
      } else if (/^(P|DD|DT|FIGCAPTION)$/.test(tag) || (/^(DIV|SECTION|BLOCKQUOTE|ARTICLE)$/.test(tag) && aTexteDirect(enfant) && !enfant.querySelector('p,li,h1,h2,h3,h4,h5,h6,pre,table'))) {
        const titreSimule = tag !== 'P' && Number(getComputedStyle(enfant).fontWeight) >= 600 && parseFloat(getComputedStyle(enfant).fontSize) >= 20;
        if (titreSimule) ajouter({ type: 'titre', niveau: 3, segments: segmentsDe(enfant) });
        // Petits textes isolés hors paragraphe (« 190 min », « Nouveau »…) : des étiquettes, pas du cours.
        else if (tag !== 'DIV' || propre(enfant.innerText).trim().split(' ').length >= 3) {
          ajouter({ type: 'para', segments: segmentsDe(enfant, (n) => n.tagName === 'IMG'), encadre: dansEncadre(enfant) || undefined });
        }
        enfant.querySelectorAll('img').forEach(image);
      } else {
        parcourir(enfant);
      }
    }
  };

  const selection = String(window.getSelection ? window.getSelection() : '').trim();
  let racine = document.querySelector('main, article, [role="main"]') || document.body;
  let cadres = 0;
  for (const f of document.querySelectorAll('iframe')) {
    cadres += 1;
    let d = null;
    try { d = f.contentDocument; } catch { d = null; } // cadre d'un autre site : inaccessible
    const corps = d && (d.querySelector('main, article, [role="main"]') || d.body);
    if (corps && (corps.innerText || '').length > (racine.innerText || '').length) racine = corps;
  }
  if (selection.length > 40) {
    return { donnees: { type: 'declic-texte', titre: document.title, blocs: [], texte: selection } };
  }
  parcourir(racine);
  const longueur = blocs.reduce((s, b) => s + (b.texte || '').length, 0);
  const affiche = propre(racine.innerText).trim();
  const diag = { cadres, ombres, racine: racine.tagName, affiche: affiche.length, blocs: blocs.length, lu: longueur };
  if (longueur < affiche.length * 0.4 && affiche.length > 200) {
    // La page est construite d'une façon que Déclic ne reconnaît pas : on garde au moins tout le texte.
    return { donnees: { type: 'declic-texte', titre: document.title, blocs: [], texte: String(racine.innerText || ''), diag } };
  }
  if (longueur < 40 && affiche.length < 40) {
    return { erreur: 'Déclic ne trouve pas de texte sur cette page. Sélectionne le texte du cours, puis réessaie.' };
  }
  const donnees = { type: 'declic-texte', version: 2, titre: document.title, blocs, diag };
  if (JSON.stringify(donnees).length > 1500000) {
    return { erreur: 'Cette page est trop longue. Sélectionne une partie du texte, puis réessaie.' };
  }
  return { donnees };
}
