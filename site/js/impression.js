// Nom du fichier PDF téléchargé (sans l'extension).

const INTERDITS = /[\\/:*?"<>|\u0000-\u001f]+/g;

export function titreFichierPdf(titre, version) {
  const propre = String(titre || '').replace(INTERDITS, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Cours';
  const suffixe = { original: 'original', reformulation: 'reformulé' }[version] || 'aéré';
  return `${propre} - ${suffixe} (Déclic)`;
}
