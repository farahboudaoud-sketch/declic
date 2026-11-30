// Bouton « Envoyer vers Déclic » (favori à glisser dans la barre du navigateur, ou extension).
// Il s'exécute sur la page du cours, là où l'élève est connecté : il lit le cours affiché
// (avec sa mise en forme) et ouvre Déclic avec ce contenu dans l'adresse
// (après le #, donc jamais envoyé à un serveur).
import { extraireCours } from './extraction.js';

export function lienFavori(adresseDeclic) {
  const code = `(function(a){var r=(${extraireCours.toString()})();`
    + 'if(r.erreur){alert(r.erreur);return;}'
    + "var f=window.open(a+'#recevoir='+encodeURIComponent(JSON.stringify(r.donnees)),'_blank');"
    + "if(!f)alert('Ton navigateur a bloqué l’ouverture de Déclic : autorise les fenêtres pop-up pour ce site.');"
    + `})(${JSON.stringify(adresseDeclic)})`;
  return `javascript:${encodeURIComponent(code)}`;
}

const TYPES = ['titre', 'para', 'code', 'image', 'tableau'];
const texteSur = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const entier = (v, min, max) => (Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : undefined);

function nettoyerSegments(segments) {
  if (!Array.isArray(segments)) return undefined;
  const res = segments
    .filter((s) => s && typeof s.t === 'string' && s.t)
    .slice(0, 400)
    .map((s) => {
      const r = { t: s.t.slice(0, 20000) };
      for (const k of ['g', 'i', 'c', 'l']) if (s[k]) r[k] = 1;
      return r;
    });
  return res.length ? res : undefined;
}

function nettoyerBloc(b) {
  if (!b || typeof b !== 'object') return null;
  const type = TYPES.includes(b.type) ? b.type : 'para';
  if (type === 'image') {
    const src = texteSur(b.src, 300000);
    if (!/^https?:\/\//.test(src) && !/^data:image\/(png|jpe?g|gif|webp);base64,/.test(src)) return null;
    return { type, src, texte: texteSur(b.texte, 500) };
  }
  if (type === 'tableau') {
    if (!Array.isArray(b.lignes)) return null;
    const lignes = b.lignes.filter(Array.isArray).slice(0, 200)
      .map((l) => l.slice(0, 20).map((c) => texteSur(c, 2000)));
    if (!lignes.length) return null;
    return { type, lignes, entete: b.entete === true, texte: lignes.map((l) => l.join(' – ')).join('\n') };
  }
  const segments = type === 'code' ? undefined : nettoyerSegments(b.segments);
  const texte = typeof b.texte === 'string' ? b.texte.slice(0, 20000) : (segments || []).map((s) => s.t).join('').trim();
  if (typeof texte !== 'string' || !texte) return null;
  const bloc = { type, texte };
  if (type === 'titre') {
    const n = entier(b.niveau, 1, 4);
    if (n) bloc.niveau = n;
  }
  if (type === 'para') {
    if (segments) bloc.segments = segments;
    const n = entier(b.niveau, 0, 4);
    if (n) bloc.niveau = n;
    if (b.encadre) bloc.encadre = true;
  }
  return bloc;
}

// Lit le contenu reçu dans l'adresse (#recevoir=…). Renvoie null si rien d'exploitable.
export function lireTexteRecu(fragment) {
  if (!fragment.startsWith('#recevoir=')) return null;
  let d;
  try {
    d = JSON.parse(decodeURIComponent(fragment.slice('#recevoir='.length)));
  } catch {
    return null;
  }
  if (!d || d.type !== 'declic-texte') return null;
  const blocs = Array.isArray(d.blocs) ? d.blocs.slice(0, 3000).map(nettoyerBloc).filter(Boolean) : [];
  return {
    titre: typeof d.titre === 'string' ? d.titre.slice(0, 200) : '',
    blocs,
    texte: typeof d.texte === 'string' ? d.texte.slice(0, 500000) : '',
    // Quelques chiffres sur la page lue, pour comprendre un cours mal reçu.
    diag: d.diag && typeof d.diag === 'object'
      ? Object.fromEntries(Object.entries(d.diag).filter(([, v]) => ['number', 'string'].includes(typeof v)).slice(0, 12).map(([k, v]) => [k.slice(0, 20), String(v).slice(0, 40)]))
      : null,
  };
}
