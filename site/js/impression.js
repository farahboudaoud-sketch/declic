// « Télécharger en PDF » : le PDF est créé par la fenêtre d'impression du navigateur.
// Le titre de la page devient le nom proposé pour le fichier.

const INTERDITS = /[\\/:*?"<>|\u0000-\u001f]+/g;

export function titreFichierPdf(titre, version) {
  const propre = String(titre || '').replace(INTERDITS, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Cours';
  const suffixe = { original: 'original', reformulation: 'reformulé' }[version] || 'aéré';
  return `${propre} - ${suffixe} (Déclic)`;
}
